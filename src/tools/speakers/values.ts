import ts from 'typescript';

/**
 * What an expression of the sources may come to, read without running it: enough of TypeScript for how our talks are written (trees in
 * constants, in functions that are given the player, in tables by stage, spread into one another). Every way a condition may go is taken.
 */

/** A piece of source with what the names around it stand for. */
export interface Read {
    node: ts.Node;
    scope: Scope;
}
/** A list that stands nowhere in the sources: what a `map` or an `Object.entries` makes. */
export interface Made {
    items: Value[];
}
export type Value = Read | Made;
export const isMade = (value: Value): value is Made => 'items' in value;

type AnyFunction = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration;
export const isFunction = (node: ts.Node): node is AnyFunction =>
    ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node);

/** What the parameters of the functions that were gone through were given. */
export class Scope {
    constructor(
        private readonly given: ReadonlyMap<ts.Symbol, Value[]> = new Map(),
        private readonly outer?: Scope,
    ) {}

    public of(symbol: ts.Symbol): Value[] | undefined {
        return this.given.get(symbol) ?? this.outer?.of(symbol);
    }

    public with(given: ReadonlyMap<ts.Symbol, Value[]>): Scope {
        return given.size === 0 ? this : new Scope(given, this);
    }
}

/** So often a function may stand within itself, and a name within what it stands for, before the reading turns back. */
const MOST_WITHIN = 3;
/** Whom a talk is with: nothing of theirs is read, so nobody asks where they come from. */
const PEOPLE = new Set(['Player', 'Npc']);

/** What a reading could not follow. `open` are parameters whose function has to be looked at from where it is called. */
export interface Gaps {
    open: Set<ts.Symbol>;
    unread: Set<ts.Node>;
}

const SAME_LIST = new Set(['filter', 'slice', 'reverse', 'sort', 'concat', 'flat', 'toSorted', 'toReversed']);
const ONE_OF_LIST = new Set(['find', 'at', 'pop', 'shift']);
const EACH_OF_LIST = new Set(['map', 'flatMap']);
const WITH_EACH = new Set([...EACH_OF_LIST, 'forEach', 'filter', 'find', 'some', 'every']);

const unwrapped = (node: ts.Node): ts.Node =>
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAwaitExpression(node)
        ? unwrapped(node.expression)
        : node;

/** A property's name, where it is written out. */
const textOf = (name: ts.PropertyName): string | undefined => {
    const written = ts.isComputedPropertyName(name) ? name.expression : name;
    return ts.isIdentifier(name) || ts.isStringLiteralLike(written) || ts.isNumericLiteral(written)
        ? (written as ts.Identifier).text
        : undefined;
};

export class Values {
    private readonly names = new Map<string, ts.Identifier[]>();
    private readonly underWay = new Map<ts.Node, number>();

    constructor(
        private readonly checker: ts.TypeChecker,
        files: readonly ts.SourceFile[],
    ) {
        const visit = (node: ts.Node): void => {
            if (ts.isIdentifier(node)) {
                const named = this.names.get(node.text);
                named ? named.push(node) : this.names.set(node.text, [node]);
            }
            ts.forEachChild(node, visit);
        };
        files.forEach(visit);
    }

    /** Reads on, unless this is being read already; then there is nothing new in it. */
    private within(node: ts.Node, most: number, read: () => Value[]): Value[] {
        const depth = this.underWay.get(node) ?? 0;
        if (depth >= most) {
            return [];
        }
        this.underWay.set(node, depth + 1);
        try {
            return read();
        } finally {
            this.underWay.set(node, depth);
        }
    }

    /** The symbol a name stands for, through its imports. */
    public symbolOf(node: ts.Node): ts.Symbol | undefined {
        const symbol =
            ts.isIdentifier(node) && ts.isShorthandPropertyAssignment(node.parent)
                ? this.checker.getShorthandAssignmentValueSymbol(node.parent)
                : this.checker.getSymbolAtLocation(node);
        return symbol && symbol.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(symbol) : symbol;
    }

    /** Everything this may be: lists, objects, functions, texts; what is none of them, or cannot be followed, is left out. */
    public of(value: Value, gaps: Gaps): Value[] {
        if (isMade(value)) {
            return [value];
        }
        const { scope } = value;
        const node = unwrapped(value.node);
        const at = (next: ts.Node): Value[] => this.of({ node: next, scope }, gaps);
        if (ts.isConditionalExpression(node)) {
            return [...at(node.whenTrue), ...at(node.whenFalse)];
        }
        if (ts.isBinaryExpression(node)) {
            const isAnd = node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
            const isOr = [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind);
            return isAnd ? at(node.right) : isOr ? [...at(node.left), ...at(node.right)] : [];
        }
        if (ts.isIdentifier(node)) {
            return this.named(node, scope, gaps);
        }
        if (ts.isPropertyAccessExpression(node)) {
            return this.members(at(node.expression), node.name.text, gaps);
        }
        if (ts.isElementAccessExpression(node)) {
            const key = node.argumentExpression;
            return this.members(at(node.expression), ts.isStringLiteralLike(key) ? key.text : undefined, gaps);
        }
        if (ts.isCallExpression(node)) {
            return this.called(node, scope, gaps);
        }
        return [{ node, scope }];
    }

    /** The members of a list, those of lists spread into it among them. */
    public items(value: Value, gaps: Gaps): Value[] {
        if (isMade(value)) {
            return value.items;
        }
        return ts.isArrayLiteralExpression(value.node)
            ? value.node.elements.flatMap(element =>
                  ts.isSpreadElement(element)
                      ? this.of({ node: element.expression, scope: value.scope }, gaps).flatMap(list => this.items(list, gaps))
                      : [{ node: element, scope: value.scope }],
              )
            : [];
    }

    /** What a function gives back, called with these. */
    public returned({ node, scope }: Read, given: readonly Value[][], gaps: Gaps): Value[] {
        if (!isFunction(node) || !node.body) {
            return [];
        }
        const { body } = node;
        const inside = scope.with(this.bound(node, given, scope));
        return this.within(node, MOST_WITHIN, () => {
            if (!ts.isBlock(body)) {
                return this.of({ node: body, scope: inside }, gaps);
            }
            const found: Value[] = [];
            const visit = (child: ts.Node): void => {
                if (ts.isReturnStatement(child) && child.expression) {
                    found.push(...this.of({ node: child.expression, scope: inside }, gaps));
                } else if (!isFunction(child)) {
                    ts.forEachChild(child, visit);
                }
            };
            visit(body);
            return found;
        });
    }

    /** What each parameter is given, or stands for where it is given nothing. */
    public bound(
        { parameters }: ts.SignatureDeclarationBase,
        given: readonly (Value[] | undefined)[],
        scope: Scope,
    ): Map<ts.Symbol, Value[]> {
        const all = new Map<ts.Symbol, Value[]>();
        parameters.forEach((parameter, index) => {
            const symbol = this.parameterSymbol(parameter);
            const value = parameter.dotDotDotToken
                ? given.slice(index).flatMap(one => one ?? [])
                : (given[index] ?? (parameter.initializer ? [{ node: parameter.initializer, scope }] : undefined));
            if (symbol && value) {
                all.set(symbol, parameter.dotDotDotToken ? [{ items: value }] : value);
            }
        });
        return all;
    }

    /** Where a function is called, by its name or by the name another function it was handed to has for it. */
    public callsOf(func: ts.Node, seen = new Set<ts.Node>()): ts.CallExpression[] {
        if (seen.has(func)) {
            return [];
        }
        seen.add(func);
        const { parent } = func;
        if (ts.isCallExpression(parent) && parent.expression !== func) {
            return this.callsInside(parent, parent.arguments.indexOf(func as ts.Expression), seen);
        }
        const name =
            ts.isFunctionDeclaration(func) || ts.isMethodDeclaration(func)
                ? func.name
                : ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)
                  ? parent.name
                  : undefined;
        return name && ts.isIdentifier(name) ? this.callsBy(name, seen) : [];
    }

    private callsBy(name: ts.Identifier, seen: Set<ts.Node>): ts.CallExpression[] {
        const symbol = this.symbolOf(name);
        return (this.names.get(name.text) ?? []).flatMap(use => {
            if (use === name) {
                return [];
            }
            const whole = ts.isPropertyAccessExpression(use.parent) && use.parent.name === use ? use.parent : use;
            const { parent } = whole;
            if (!ts.isCallExpression(parent) || this.symbolOf(use) !== symbol) {
                return [];
            }
            return parent.expression === whole ? [parent] : this.callsInside(parent, parent.arguments.indexOf(whole), seen);
        });
    }

    /** Where a function is called by whom it was handed to. */
    private callsInside(call: ts.CallExpression, index: number, seen: Set<ts.Node>): ts.CallExpression[] {
        const gaps: Gaps = { open: new Set(), unread: new Set() };
        return this.of({ node: call.expression, scope: new Scope() }, gaps).flatMap(value => {
            const parameter = !isMade(value) && isFunction(value.node) ? value.node.parameters[index]?.name : undefined;
            return parameter && ts.isIdentifier(parameter) ? this.callsBy(parameter, seen) : [];
        });
    }

    private parameterSymbol(parameter: ts.ParameterDeclaration): ts.Symbol | undefined {
        // One taken apart where it is declared has no name of its own: the checker has a symbol for it all the same
        return ts.isIdentifier(parameter.name)
            ? this.checker.getSymbolAtLocation(parameter.name)
            : (parameter as unknown as { symbol?: ts.Symbol }).symbol;
    }

    private named(node: ts.Identifier, scope: Scope, gaps: Gaps): Value[] {
        const symbol = this.symbolOf(node);
        if (!symbol || node.text === 'undefined') {
            return [];
        }
        const declared = symbol.valueDeclaration ?? symbol.declarations?.[0];
        if (!declared) {
            return [];
        }
        const given = scope.of(symbol);
        return given
            ? this.within(declared, MOST_WITHIN, () => given.flatMap(value => this.of(value, gaps)))
            : this.within(declared, 1, () => [
                  ...this.declared(declared, symbol, scope, gaps),
                  ...this.assigned(node, symbol, scope, gaps),
              ]);
    }

    private declared(declared: ts.Declaration, symbol: ts.Symbol, scope: Scope, gaps: Gaps): Value[] {
        if (ts.isBindingElement(declared)) {
            const from = declared.parent;
            const whole = this.declared(from.parent as ts.Declaration, symbol, scope, gaps);
            if (ts.isArrayBindingPattern(from)) {
                const index = from.elements.indexOf(declared);
                return whole.flatMap(list => {
                    const items = this.items(list, gaps);
                    return items[index] ? this.of(items[index], gaps) : [];
                });
            }
            const key = declared.propertyName ?? declared.name;
            return this.members(whole, ts.isIdentifier(key) ? key.text : undefined, gaps);
        }
        if (ts.isParameter(declared)) {
            return this.parameter(declared, scope, gaps);
        }
        if (ts.isVariableDeclaration(declared)) {
            const loop = declared.parent.parent;
            if (ts.isForOfStatement(loop)) {
                return this.of({ node: loop.expression, scope }, gaps)
                    .flatMap(list => this.items(list, gaps))
                    .flatMap(item => this.of(item, gaps));
            }
            return declared.initializer ? this.of({ node: declared.initializer, scope }, gaps) : [];
        }
        return isFunction(declared) ? [{ node: declared, scope }] : [];
    }

    private parameter(parameter: ts.ParameterDeclaration, scope: Scope, gaps: Gaps): Value[] {
        const symbol = this.parameterSymbol(parameter);
        const given = symbol && scope.of(symbol);
        if (given) {
            return given.flatMap(value => this.of(value, gaps));
        }
        const lists = this.listsOf(parameter.parent);
        if (lists.length !== 0) {
            return parameter.parent.parameters.indexOf(parameter) === 0
                ? lists
                      .flatMap(node => this.of({ node, scope }, gaps))
                      .flatMap(list => this.items(list, gaps))
                      .flatMap(item => this.of(item, gaps))
                : [];
        }
        if (symbol && !PEOPLE.has(this.checker.getTypeAtLocation(parameter).symbol?.name)) {
            gaps.open.add(symbol);
        }
        return [];
    }

    /** The lists a function is handed each one of, by `map` and its like: written there, or by its name. */
    private listsOf(func: ts.Node): ts.Expression[] {
        const listOf = (handed: ts.Node): ts.Expression[] => {
            const call = handed.parent;
            return ts.isCallExpression(call) &&
                call.arguments[0] === handed &&
                ts.isPropertyAccessExpression(call.expression) &&
                WITH_EACH.has(call.expression.name.text)
                ? [call.expression.expression]
                : [];
        };
        const { parent } = func;
        if (!ts.isVariableDeclaration(parent) || !ts.isIdentifier(parent.name)) {
            return listOf(func);
        }
        const symbol = this.symbolOf(parent.name);
        return (this.names.get(parent.name.text) ?? [])
            .filter(use => listOf(use).length !== 0 && this.symbolOf(use) === symbol)
            .flatMap(listOf);
    }

    /** What a name is set to after it is declared, and what is put into a list of that name. */
    private assigned(node: ts.Identifier, symbol: ts.Symbol, scope: Scope, gaps: Gaps): Value[] {
        const isVariable = symbol.valueDeclaration && ts.isVariableDeclaration(symbol.valueDeclaration);
        return isVariable
            ? (this.names.get(node.text) ?? []).flatMap(use => {
                  const { parent } = use;
                  const isSet =
                      ts.isBinaryExpression(parent) && parent.left === use && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
                  const isPut =
                      ts.isPropertyAccessExpression(parent) &&
                      parent.expression === use &&
                      ['push', 'unshift'].includes(parent.name.text) &&
                      ts.isCallExpression(parent.parent);
                  if ((!isSet && !isPut) || this.symbolOf(use) !== symbol) {
                      return [];
                  }
                  if (isSet) {
                      return this.of({ node: parent.right, scope }, gaps);
                  }
                  const items = (parent.parent as ts.CallExpression).arguments.flatMap((put): Value[] =>
                      ts.isSpreadElement(put)
                          ? this.of({ node: put.expression, scope }, gaps).flatMap(list => this.items(list, gaps))
                          : [{ node: put, scope }],
                  );
                  return [{ items }];
              })
            : [];
    }

    /** What stands under a name in these, or under any where the name is not known. */
    public members(owners: Value[], name: string | undefined, gaps: Gaps): Value[] {
        return owners.flatMap(owner => {
            if (isMade(owner) || ts.isArrayLiteralExpression(owner.node)) {
                return this.items(owner, gaps).flatMap(item => this.of(item, gaps));
            }
            if (!ts.isObjectLiteralExpression(owner.node)) {
                return [];
            }
            const { scope } = owner;
            return owner.node.properties.flatMap((property): Value[] => {
                if (ts.isSpreadAssignment(property)) {
                    return this.members(this.of({ node: property.expression, scope }, gaps), name, gaps);
                }
                const key = textOf(property.name);
                if (name !== undefined && key !== undefined && key !== name) {
                    return [];
                }
                if (ts.isShorthandPropertyAssignment(property)) {
                    return this.named(property.name, scope, gaps);
                }
                return ts.isPropertyAssignment(property)
                    ? this.of({ node: property.initializer, scope }, gaps)
                    : ts.isMethodDeclaration(property)
                      ? [{ node: property, scope }]
                      : [];
            });
        });
    }

    private called(node: ts.CallExpression, scope: Scope, gaps: Gaps): Value[] {
        const { expression } = node;
        const given = node.arguments.map((argument): Value[] => [{ node: argument, scope }]);
        if (ts.isPropertyAccessExpression(expression)) {
            const method = expression.name.text;
            const receiver = { node: expression.expression, scope };
            if (ts.isIdentifier(expression.expression) && expression.expression.text === 'Object' && node.arguments.length === 1) {
                return this.tableOf(method, { node: node.arguments[0], scope }, gaps);
            }
            const [from, to] = node.arguments;
            if (method === 'replace' && from && to && ts.isStringLiteralLike(from) && ts.isStringLiteralLike(to)) {
                return this.of(receiver, gaps).flatMap(value =>
                    !isMade(value) && ts.isStringLiteralLike(value.node)
                        ? [{ node: ts.factory.createStringLiteral(value.node.text.replace(from.text, to.text)), scope }]
                        : [],
                );
            }
            if (SAME_LIST.has(method)) {
                return [...this.of(receiver, gaps), ...(method === 'concat' ? given.flatMap(([one]) => this.of(one, gaps)) : [])];
            }
            if (ONE_OF_LIST.has(method)) {
                return this.members(this.of(receiver, gaps), undefined, gaps);
            }
            if (EACH_OF_LIST.has(method) && node.arguments[0]) {
                const each = this.of({ node: node.arguments[0], scope }, gaps).flatMap(made =>
                    isMade(made) ? [] : this.returned(made, [], gaps),
                );
                return method === 'map'
                    ? [{ items: each }]
                    : each.map(list => (isMade(list) || ts.isArrayLiteralExpression(list.node) ? list : { items: [list] }));
            }
        }
        const functions = this.of({ node: expression, scope }, gaps).filter(
            (value): value is Read => !isMade(value) && isFunction(value.node) && !!value.node.body,
        );
        if (functions.length === 0) {
            gaps.unread.add(node);
        }
        return functions.flatMap(func => this.returned(func, given, gaps));
    }

    /** `Object.values` and `Object.entries` of a table that is written out. */
    private tableOf(method: string, table: Read, gaps: Gaps): Value[] {
        return this.of(table, gaps).flatMap(owner => {
            if (method === 'values') {
                return [{ items: this.members([owner], undefined, gaps) }];
            }
            if (method !== 'entries' || isMade(owner) || !ts.isObjectLiteralExpression(owner.node)) {
                return [];
            }
            const rows = owner.node.properties.map(property => {
                const { name } = property;
                const held = name ? this.members([owner], textOf(name), gaps) : [];
                return { items: [{ node: property.name ?? property, scope: owner.scope }, ...held] };
            });
            return [{ items: rows }];
        });
    }
}
