import ts from 'typescript';

/** What a name is asked for as, where the call it stands in says so. */
export type Kind = 'item' | 'npc' | 'object' | 'sound' | 'song' | 'quest' | 'shop' | 'spell' | 'table' | 'maker' | 'special';

export interface Named {
    /** The key; of one put together, its pieces with a `*` for each gap. */
    key: string;
    line: number;
    /** By the call it is given to: `gameId('rs:rope')` wants an item. */
    as?: Kind;
    /** Whether that call takes the key to the letter; the others take `rs:cake` for the first of its variations, `rs:cake:0`. */
    isExact?: boolean;
}

/** Calls whose first argument is a key of one kind. */
const ASKS: Record<string, Kind> = {
    gameId: 'item',
    findItem: 'item',
    findNpc: 'npc',
    spawnNpc: 'npc',
    findNpcsByKey: 'npc',
    findQuest: 'quest',
    getQuest: 'quest',
    findShop: 'shop',
    playSound: 'sound',
    registerSpecialAttack: 'special',
    dropMaker: 'maker',
    setDropMaker: 'maker',
};
/** Fields that hold an item's key and nothing else. */
const ITEM_FIELDS = new Set(['itemKey']);
const EXACT = new Set(['gameId', ...ITEM_FIELDS]);
const GAP = '*';

const nameOf = (callee: ts.Expression): string =>
    ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';

const askedAs = (node: ts.Node): Pick<Named, 'as' | 'isExact'> => {
    const { parent } = node;
    const isAsked = ts.isCallExpression(parent) && parent.arguments[0] === node;
    const by = isAsked
        ? nameOf(parent.expression)
        : ts.isPropertyAssignment(parent) && parent.initializer === node
          ? parent.name.getText()
          : '';
    const as = isAsked ? ASKS[by] : ITEM_FIELDS.has(by) ? 'item' : undefined;
    return as ? { as, ...(EXACT.has(by) ? { isExact: true } : {}) } : {};
};

/** Whether this is what a plugin calls itself: nobody is asked for it. */
const isOwnName = ({ parent }: ts.Node): boolean => ts.isPropertyAssignment(parent) && parent.name.getText() === 'pluginId';

/**
 * Every `rs:` key a file of code names, as TypeScript reads it: none in a comment, and those put together from pieces with a gap for each piece. A
 * key that ends open (`'rs:grimy_'`) is the first piece of one.
 */
export const namesIn = (path: string, text: string): Named[] => {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const found: Named[] = [];
    const add = (node: ts.Node, key: string): void => {
        if (!key.startsWith('rs:') || isOwnName(node)) {
            return;
        }
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        found.push({ key: /[_:/]$/.test(key) ? key + GAP : key, line: line + 1, ...askedAs(node) });
    };
    const visit = (node: ts.Node): void => {
        if (ts.isImportDeclaration(node)) {
            return;
        }
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
            add(node, node.text);
        } else if (ts.isTemplateExpression(node)) {
            add(node, node.head.text + node.templateSpans.map(({ literal }) => GAP + literal.text).join(''));
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
};

/** The same of a file of data: its keys and its values. */
export const namesInData = (text: string): Named[] => {
    const found = new Set<string>();
    const visit = (value: unknown): void => {
        if (typeof value === 'string') {
            if (/^rs:\S+$/.test(value)) {
                found.add(value);
            }
        } else if (value && typeof value === 'object') {
            if (!Array.isArray(value)) {
                Object.keys(value).forEach(visit);
            }
            Object.values(value).forEach(visit);
        }
    };
    visit(JSON.parse(text));
    return [...found].map(key => ({ key, line: 0 }));
};

/** Whether a register has the key; of one with gaps, whether it has any that could come of it. */
export const isKnown = (key: string, known: ReadonlySet<string>): boolean => {
    if (!key.includes(GAP)) {
        return known.has(key);
    }
    const pattern = new RegExp(
        `^${key
            .split(GAP)
            .map(piece => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('[a-z0-9_:]+')}$`,
    );
    return [...known].some(each => pattern.test(each));
};
