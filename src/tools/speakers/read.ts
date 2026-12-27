import { relative } from 'path';
import ts from 'typescript';
import { type Gaps, type Read, Scope, type Value, Values, isFunction, isMade } from './values';

/**
 * Who speaks in our talks, and whether they are entered for it. A line of a talk names its speaker by its parameter
 * (`mender => [Mood.neutral, '...']`), and the talk is begun with those who take part (`dialogue([player, { npc, key: 'mender' }], tree)`). A
 * speaker nobody is entered for loses the line, the choice that led to it says nothing, and the server only writes an error.
 */
export interface Fault {
    speaker: string;
    /** Where the line stands, and where the talk is begun that has nobody for it. */
    line: string;
    talk: string;
    entered: string[];
}
export interface Reading {
    talks: number;
    /** How many lines of somebody other than the player were found in some talk. */
    lines: number;
    faults: Fault[];
    /** Lines no talk was seen to lead to: they were not checked. */
    unread: string[];
}

/** Parameters that name a box and not a speaker (dialogue.ts), and the player. */
const BOXES = new Set(['text', 'overlay', 'item', 'items', 'titled', 'player']);
/** Lines of a tree that say nothing: something is done, or it goes on at another place of the same tree. */
const SILENT = new Set(['DialogueFunction', 'GoToAction']);
const ENGINE = 'actor/dialogue.ts';
const CONVERSATION = 'quests/conversation.ts';
/** How far back a tree is followed from where it is said to where it is made, and how many ways there. */
const FARTHEST = 8;
const MOST_WAYS = 400;

/** From a function's parameter that stands open to one of its calls. */
interface Step {
    func: ts.SignatureDeclaration;
    from: ts.CallExpression;
    open: ts.Symbol;
}

export const readTalks = (program: ts.Program, files: readonly ts.SourceFile[], root: string): Reading => {
    const checker = program.getTypeChecker();
    const values = new Values(checker, files);
    const where = (node: ts.Node): string => {
        const file = node.getSourceFile();
        return `${relative(root, file.fileName)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    };
    const isNamed = (node: ts.Node, name: string, file: string): boolean => {
        const symbol = values.symbolOf(node);
        const declared = symbol?.declarations?.[0]?.getSourceFile().fileName;
        return symbol?.name === name && !!declared?.endsWith(file);
    };

    /** The lines of a tree by who says them; into its answers, and on to the trees it leads to. */
    const speakersIn = (tree: Value, gaps: Gaps): Map<ts.Node, string> => {
        const found = new Map<ts.Node, string>();
        const seen = new Set<ts.Node>();
        const returnsOf = (func: Read): void => values.returned(func, [], gaps).forEach(all);
        const said = (value: Read): void => {
            const { node } = value;
            if (!isFunction(node) || seen.has(node)) {
                return;
            }
            seen.add(node);
            const name = node.parameters[0]?.name;
            if (!name || name.getText() === 'options' || name.getText() === 'subtree') {
                returnsOf(value);
            } else if (ts.isIdentifier(name) && !BOXES.has(name.text)) {
                found.set(node, name.text);
            }
        };
        const one = (value: Value): void => {
            if (isMade(value)) {
                value.items.forEach(one);
                return;
            }
            const { scope } = value;
            let { node } = value;
            while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
                node = node.expression;
            }
            if (ts.isCallExpression(node)) {
                if (isNamed(node.expression, 'leadTo', ENGINE)) {
                    values.of({ node: node.arguments[0], scope }, gaps).forEach(to => {
                        if (!isMade(to) && !seen.has(to.node)) {
                            seen.add(to.node);
                            returnsOf(to);
                        }
                    });
                    return;
                }
                if (SILENT.has(checker.getTypeAtLocation(node).symbol?.name)) {
                    return;
                }
            }
            values.of({ node, scope }, gaps).forEach(all);
        };
        const all = (value: Value): void => {
            if (isMade(value) || ts.isArrayLiteralExpression(value.node)) {
                values.items(value, gaps).forEach(one);
            } else if (ts.isNewExpression(value.node) && isNamed(value.node.expression, 'TitledOptions', ENGINE)) {
                values.of({ node: value.node.arguments![1], scope: value.scope }, gaps).forEach(all);
            } else {
                said(value);
            }
        };
        // A function here is not a line of a tree, but what is done in place of one
        if (isMade(tree) || !isFunction(tree.node)) {
            all(tree);
        }
        return found;
    };

    const keysOf = (key: Value): string[] => (!isMade(key) && ts.isStringLiteralLike(key.node) ? [key.node.text] : []);
    /** Where the text itself is not to be read, every one its type allows: then a line may still be another's than who is entered. */
    const keyByType = (taker: ts.Node): string[] => {
        const key = checker.getTypeAtLocation(taker).getProperty('key');
        const type = key && checker.getTypeOfSymbolAtLocation(key, taker);
        return (type?.isUnion() ? type.types : type ? [type] : []).flatMap(one => (one.isStringLiteral() ? [one.value] : []));
    };

    /** Whom a talk is begun with; undefined where that is not to be read, so that nobody is said to be missing. */
    const enteredIn = (list: Value, gaps: Gaps): Set<string> | undefined => {
        const keys = new Set<string>();
        for (const value of values.of(list, gaps)) {
            for (const item of values.items(value, gaps).flatMap(one => values.of(one, gaps))) {
                if (isMade(item) || !ts.isObjectLiteralExpression(item.node)) {
                    continue;
                }
                const read = values.members([item], 'key', gaps).map(keysOf);
                const named = read.length === 0 || read.some(some => some.length === 0) ? [keyByType(item.node)] : read;
                if (named.some(some => some.length === 0)) {
                    return undefined;
                }
                named.flat().forEach(key => keys.add(key));
            }
        }
        return keys;
    };

    const faults = new Map<string, Fault>();
    const heard = new Set<ts.Node>();
    const functionOf = (parameter: ts.Symbol): Step['func'] => parameter.declarations![0].parent as ts.SignatureDeclaration;

    /**
     * A talk as it is begun: what it is given there, and where a parameter stands for that, by every call of its function, and by every call
     * of the function that one stands in. All of a way's parameters are looked up in the one scope.
     */
    const hears = (call: ts.CallExpression, way: readonly Step[], ways: { left: number }): void => {
        if (ways.left-- <= 0) {
            return;
        }
        const given = new Map<ts.Symbol, Value[]>();
        const scope = new Scope(given);
        for (const { func, from, open } of way) {
            const handed = from.arguments.map((argument): Value[] => [{ node: argument, scope }]);
            // Given nothing there, it stands for nothing
            given.set(open, []);
            values.bound(func, handed, scope).forEach((value, symbol) => given.set(symbol, value));
        }
        const gaps: Gaps = { open: new Set(), unread: new Set() };
        const [takingPart, tree] = call.arguments;
        const entered = enteredIn({ node: takingPart, scope }, gaps);
        const spoken = new Map(
            values.of({ node: tree, scope }, gaps).flatMap(value => {
                // A conversation's parts: a function for each, which gives a tree
                if (!isMade(value) && ts.isObjectLiteralExpression(value.node)) {
                    return values
                        .of(value, gaps)
                        .flatMap(parts => [...partsOf(parts as Read, gaps)])
                        .flatMap(part => [...speakersIn(part, gaps)]);
                }
                return [...speakersIn(value, gaps)];
            }),
        );
        for (const open of gaps.open) {
            const func = functionOf(open);
            const calls = way.length < FARTHEST ? values.callsOf(func) : [];
            if (calls.length !== 0) {
                calls.forEach(from => hears(call, [...way, { func, from, open }], ways));
                return;
            }
        }
        for (const [line, speaker] of entered ? spoken : []) {
            heard.add(line);
            if (!entered!.has(speaker)) {
                const fault = { speaker, line: where(line), talk: where(call), entered: [...entered!] };
                faults.set(`${fault.line} ${fault.talk}`, fault);
            }
        }
    };
    const partsOf = (parts: Read, gaps: Gaps): Value[] =>
        (parts.node as ts.ObjectLiteralExpression).properties.flatMap(property => {
            if (ts.isSpreadAssignment(property)) {
                return values
                    .of({ node: property.expression, scope: parts.scope }, gaps)
                    .flatMap(more => (!isMade(more) && ts.isObjectLiteralExpression(more.node) ? partsOf(more, gaps) : []));
            }
            const held = ts.isPropertyAssignment(property)
                ? values.of({ node: property.initializer, scope: parts.scope }, gaps)
                : ts.isShorthandPropertyAssignment(property)
                  ? values.of({ node: property.name, scope: parts.scope }, gaps)
                  : [{ node: property, scope: parts.scope }];
            return held.flatMap(part => (isMade(part) ? [] : values.returned(part, [], gaps)));
        });

    let talks = 0;
    const lines = new Set<ts.Node>();
    for (const file of files) {
        const isConversation = file.fileName.endsWith(CONVERSATION);
        const visit = (node: ts.Node): void => {
            if (
                ts.isCallExpression(node) &&
                node.arguments.length > 1 &&
                !isConversation &&
                (isNamed(node.expression, 'dialogue', ENGINE) || isNamed(node.expression, 'converse', CONVERSATION))
            ) {
                talks++;
                hears(node, [], { left: MOST_WAYS });
            }
            if (ts.isArrowFunction(node) && isLine(checker, node)) {
                lines.add(node);
            }
            ts.forEachChild(node, visit);
        };
        visit(file);
    }
    return {
        talks,
        lines: heard.size,
        faults: [...faults.values()].sort((a, b) => (a.line < b.line ? -1 : 1)),
        unread: [...lines].filter(line => !heard.has(line)).map(where),
    };
};

/** Whether this is what somebody other than the player says: one parameter, and a mood with words for it. */
const isLine = (checker: ts.TypeChecker, { parameters, body }: ts.ArrowFunction): boolean => {
    const speaker = parameters[0]?.name;
    if (parameters.length !== 1 || parameters[0].type || !ts.isIdentifier(speaker) || BOXES.has(speaker.text)) {
        return false;
    }
    if (!ts.isArrayLiteralExpression(body) || body.elements.length !== 2) {
        return false;
    }
    const type = checker.getTypeAtLocation(body.elements[0]);
    const mood = type.isUnion() ? type.types[0] : type;
    const symbol = mood.symbol as (ts.Symbol & { parent?: ts.Symbol }) | undefined;
    return symbol?.name === 'Emote' || symbol?.parent?.name === 'Emote';
};
