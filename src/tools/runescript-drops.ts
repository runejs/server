/**
 * Reads 2004scape's drop scripts (RuneScript) into drop tables. Not a RuneScript interpreter: it knows the shape the
 * drop scripts are written in (drops added outright, then one `random(N)` roll walked down an if/else chain of
 * `$roll < K` tests, with the shared tables called as procs) and turns each `obj_add` into a drop whose chance is
 * the share of the roll its branch covers. Anything outside that shape is an {@link UnreadableScript}, so a script is
 * read whole or not at all.
 */

export class UnreadableScript extends Error {}

interface Token {
    kind: 'word' | 'num' | 'var' | 'const' | 'varp' | 'proc' | 'label' | 'str' | 'punct';
    text: string;
}

export type Expr =
    | { kind: 'word' | 'var' | 'const' | 'varp' | 'str'; name: string }
    | { kind: 'num'; value: number }
    | { kind: 'call'; name: string; args: Expr[] }
    | { kind: 'binop'; op: string; left: Expr; right: Expr }
    | { kind: 'tuple'; items: Expr[] };

export type Stmt =
    | { kind: 'if'; cond: Expr; then: Stmt[]; else?: Stmt[] }
    | { kind: 'expr'; expr: Expr }
    | { kind: 'assign'; name: string; value?: Expr }
    | { kind: 'return'; value?: Expr }
    | { kind: 'jump'; label: string };

const tokenize = (source: string): Token[] => {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
    const tokens: Token[] = [];
    const pattern = /\s+|"(?:[^"\\]|\\.)*"|\$\w+|\^\w+|%\w+|~\w+|@\w+|\d+[A-Za-z_]\w*|\d+|[A-Za-z_]\w*|[(){};,=!<>&|+\-*/]/gy;
    let match = pattern.exec(text);
    while (match !== null && match[0] !== '') {
        const piece = match[0];
        if (!/^\s+$/.test(piece)) {
            const kind: Token['kind'] = piece.startsWith('"')
                ? 'str'
                : piece.startsWith('$')
                  ? 'var'
                  : piece.startsWith('^')
                    ? 'const'
                    : piece.startsWith('%')
                      ? 'varp'
                      : piece.startsWith('~')
                        ? 'proc'
                        : piece.startsWith('@')
                          ? 'label'
                          : /^\d+$/.test(piece)
                            ? 'num'
                            : /^\w/.test(piece)
                              ? 'word'
                              : 'punct';
            tokens.push({ kind, text: piece });
        }
        if (pattern.lastIndex >= text.length) {
            break;
        }
        match = pattern.exec(text);
    }
    if (pattern.lastIndex < text.length && text.slice(pattern.lastIndex).trim()) {
        throw new UnreadableScript(`cannot read "${text.slice(pattern.lastIndex, pattern.lastIndex + 20)}"`);
    }
    return tokens;
};

/**
 * The statements of a script body.
 */
export const parseBody = (source: string): Stmt[] => {
    const tokens = tokenize(source);
    let at = 0;
    const peek = (offset = 0): Token | undefined => tokens[at + offset];
    const take = (text?: string): Token => {
        const token = tokens[at];
        if (!token || (text !== undefined && token.text !== text)) {
            throw new UnreadableScript(`expected ${text ?? 'more'} but found ${token?.text ?? 'the end'}`);
        }
        at++;
        return token;
    };

    const primary = (): Expr => {
        const token = take();
        if (token.text === '(') {
            const items = [expression()];
            while (peek()?.text === ',') {
                take(',');
                items.push(expression());
            }
            take(')');
            return items.length === 1 ? items[0] : { kind: 'tuple', items };
        }
        if (token.kind === 'num') {
            return { kind: 'num', value: Number(token.text) };
        }
        if ((token.kind === 'word' || token.kind === 'proc') && peek()?.text === '(') {
            take('(');
            const args: Expr[] = [];
            while (peek()?.text !== ')') {
                args.push(expression());
                if (peek()?.text === ',') {
                    take(',');
                }
            }
            take(')');
            return { kind: 'call', name: token.text, args };
        }
        if (token.kind === 'proc') {
            return { kind: 'call', name: token.text, args: [] };
        }
        if (token.kind === 'word' || token.kind === 'var' || token.kind === 'const' || token.kind === 'varp' || token.kind === 'str') {
            return { kind: token.kind, name: token.text };
        }
        throw new UnreadableScript(`unexpected ${token.text}`);
    };
    const comparison = (): Expr => {
        const left = primary();
        const op = peek()?.text;
        if (op === '+' || op === '-' || op === '*' || op === '/') {
            // Arithmetic, as in calc(): kept as written, read only where a number is wanted
            take();
            return { kind: 'binop', op, left, right: comparison() };
        }
        if (op === '<' || op === '>' || op === '=' || op === '!') {
            take();
            // <= and >= as RuneScript writes them
            let full = op;
            if ((op === '<' || op === '>') && peek()?.text === '=') {
                take('=');
                full += '=';
            }
            return { kind: 'binop', op: full, left, right: primary() };
        }
        return left;
    };
    function expression(): Expr {
        let left = comparison();
        while (peek()?.text === '&' || peek()?.text === '|') {
            const op = take().text;
            left = { kind: 'binop', op, left, right: comparison() };
        }
        return left;
    }

    const block = (): Stmt[] => {
        take('{');
        const body: Stmt[] = [];
        while (peek()?.text !== '}') {
            body.push(statement());
        }
        take('}');
        return body;
    };
    const ifStatement = (): Stmt => {
        take('if');
        take('(');
        const cond = expression();
        take(')');
        const then = block();
        if (peek()?.text !== 'else') {
            return { kind: 'if', cond, then };
        }
        take('else');
        return { kind: 'if', cond, then, else: peek()?.text === 'if' ? [ifStatement()] : block() };
    };
    function statement(): Stmt {
        const token = peek();
        if (!token) {
            throw new UnreadableScript('unexpected end');
        }
        if (token.text === 'if') {
            return ifStatement();
        }
        if (token.text === 'return') {
            take('return');
            if (peek()?.text === ';') {
                take(';');
                return { kind: 'return' };
            }
            const value = primary();
            take(';');
            return { kind: 'return', value };
        }
        if (token.kind === 'label') {
            take();
            take(';');
            return { kind: 'jump', label: token.text.slice(1) };
        }
        if (token.kind === 'word' && token.text.startsWith('def_')) {
            take();
            const name = take().text;
            let value: Expr | undefined;
            if (peek()?.text === '=') {
                take('=');
                value = expression();
            }
            take(';');
            return { kind: 'assign', name, value };
        }
        if (token.kind === 'var' && peek(1)?.text === '=') {
            take();
            take('=');
            const value = expression();
            take(';');
            return { kind: 'assign', name: token.text, value };
        }
        const expr = expression();
        take(';');
        return { kind: 'expr', expr };
    }

    const body: Stmt[] = [];
    while (at < tokens.length) {
        body.push(statement());
    }
    return body;
};

/** What a drop gives: an item by its 2004scape name, or a shared table by its proc. */
export type DropRef = { item: string } | { proc: string } | { param: string };

export interface ReadDrop {
    ref: DropRef;
    amount: number;
    amountMax?: number;
    /** `always`, or the share of a roll: `hits` of `of`, the roll being `roll` (its order in the script). */
    chance: 'always' | { hits: number; of: number; roll: number };
}

export interface ReadScript {
    drops: ReadDrop[];
    /** What was read on an assumption, or left out, in words */
    notes: string[];
}

/**
 * The facts a script may test that the reader decides, as the notes say: a members world, no clue scrolls, and
 * the plain path through the gem table.
 */
export interface ScriptWorld {
    /** The NPC the script runs for, by its 2004scape name, for `npc_type = ...` tests. */
    npcType: string;
    /** Procs, by name with their `~`, read in place of a call to them. */
    procs: Map<string, Stmt[]>;
}

interface Range {
    roll: number;
    of: number;
    from: number;
    to: number;
}

type Truth = boolean | { roll: number; from: number; to: number };

const describe = (expr: Expr): string => {
    switch (expr.kind) {
        case 'num':
            return String(expr.value);
        case 'call':
            return `${expr.name}(${expr.args.map(describe).join(', ')})`;
        case 'binop':
            return `${describe(expr.left)} ${expr.op} ${describe(expr.right)}`;
        case 'tuple':
            return `(${expr.items.map(describe).join(', ')})`;
        default:
            return expr.name;
    }
};

// Tests the reader settles, each with what it takes them to be and why
const SETTLED: Record<string, { truth: boolean; note?: string }> = {
    'map_members = ^true': { truth: true },
    'map_members = ^false': { truth: false },
    'npc_findhero = ^false': { truth: false },
    'npc_findhero = ^true': { truth: true },
    'inv_total(worn, ring_of_wealth) > 0': { truth: false, note: 'the ring of wealth is not worn (its gem table is not read)' },
    '%legendsquest = ^legends_complete': { truth: false, note: "Legends' Quest is taken as not done (no mega-rare gems)" },
    'coordz(coord) > 6400': { truth: false, note: 'read as above ground (nature talisman, not chaos)' },
};

/**
 * The drops a script gives, as {@link ReadScript}.
 */
export const readDrops = (body: Stmt[], world: ScriptWorld): ReadScript => {
    const drops: ReadDrop[] = [];
    const notes = new Set<string>();
    const rolls = new Map<string, { roll: number; of: number }>();
    let rollCount = 0;
    const values = new Map<string, number>();

    const number = (expr: Expr): number => {
        if (expr.kind === 'num') {
            return expr.value;
        }
        if (expr.kind === 'var' && values.has(expr.name)) {
            return values.get(expr.name)!;
        }
        throw new UnreadableScript(`not a number: ${describe(expr)}`);
    };

    const truth = (cond: Expr): Truth => {
        const text = describe(cond);
        const settled = SETTLED[text];
        if (settled) {
            if (settled.note) {
                notes.add(settled.note);
            }
            return settled.truth;
        }
        if (cond.kind === 'binop' && (cond.op === '&' || cond.op === '|')) {
            const left = truth(cond.left);
            const right = truth(cond.right);
            if (cond.op === '&') {
                if (left === false || right === false) return false;
                if (left === true) return right;
                if (right === true) return left;
                if (left.roll === right.roll)
                    return { roll: left.roll, from: Math.max(left.from, right.from), to: Math.min(left.to, right.to) };
            } else {
                if (left === true || right === true) return true;
                if (left === false) return right;
                if (right === false) return left;
            }
            throw new UnreadableScript(`cannot settle ${text}`);
        }
        // A drop for a quest's stage: left out, as the quests' varps are not ours
        if (cond.kind === 'binop' && cond.left.kind === 'varp' && (cond.op === '=' || cond.op === '>=' || cond.op === '<')) {
            notes.add(`a drop for ${cond.left.name.slice(1)} at ${describe(cond.right).replace(/^\^/, '')} left out`);
            return false;
        }
        if (cond.kind === 'binop' && cond.left.kind === 'word' && cond.left.name === 'npc_type' && cond.right.kind === 'word') {
            return (cond.op === '=') === (cond.right.name === world.npcType);
        }
        if (cond.kind === 'binop' && cond.left.kind === 'var' && rolls.has(cond.left.name)) {
            const { roll, of } = rolls.get(cond.left.name)!;
            const bound = number(cond.right);
            switch (cond.op) {
                case '<':
                    return { roll, from: 0, to: bound };
                case '<=':
                    return { roll, from: 0, to: bound + 1 };
                case '>':
                    return { roll, from: bound + 1, to: of };
                case '>=':
                    return { roll, from: bound, to: of };
                case '=':
                    return { roll, from: bound, to: bound + 1 };
            }
        }
        throw new UnreadableScript(`cannot settle ${text}`);
    };

    const within = (range: Range | null, condition: Truth, negate: boolean): Range | null | false => {
        if (typeof condition === 'boolean') {
            return condition !== negate ? range : false;
        }
        const of = rolls.get([...rolls.entries()].find(([, entry]) => entry.roll === condition.roll)![0])!.of;
        if (range && range.roll !== condition.roll) {
            throw new UnreadableScript('two rolls tested together');
        }
        const base = range ?? { roll: condition.roll, of, from: 0, to: of };
        if (!negate) {
            return { ...base, from: Math.max(base.from, condition.from), to: Math.min(base.to, condition.to) };
        }
        // Outside the condition's span: the script's chains only ever leave one side of it
        if (condition.from <= base.from) {
            return { ...base, from: Math.max(base.from, condition.to) };
        }
        if (condition.to >= base.to) {
            return { ...base, to: Math.min(base.to, condition.from) };
        }
        throw new UnreadableScript('a test that splits a roll in two');
    };

    const emit = (ref: DropRef, amount: Expr | undefined, range: Range | null) => {
        if (range && range.from >= range.to) {
            return;
        }
        // A share that has returned drops nothing more: a drop over it would be read for the whole roll, wrongly
        if (returned.some(done => !range || (done.roll === range.roll && done.from < range.to && range.from < done.to))) {
            throw new UnreadableScript('a drop after part of a roll has returned');
        }
        let least = 1;
        let most: number | undefined;
        if (amount) {
            if (amount.kind === 'call' && amount.name === '~random_range') {
                [least, most] = amount.args.map(number);
            } else {
                least = number(amount);
            }
        }
        drops.push({
            ref,
            amount: least,
            amountMax: most,
            chance: range ? { hits: range.to - range.from, of: range.of, roll: range.roll } : 'always',
        });
    };

    const refOf = (expr: Expr): DropRef | null => {
        if (expr.kind === 'word') {
            return expr.name === 'null' ? null : { item: expr.name };
        }
        if (expr.kind === 'call' && expr.name.startsWith('~') && expr.args.length === 0) {
            return { proc: expr.name };
        }
        if (expr.kind === 'call' && expr.name === 'npc_param' && expr.args[0]?.kind === 'word') {
            return { param: expr.args[0].name };
        }
        throw new UnreadableScript(`not an item: ${describe(expr)}`);
    };

    // The shares of a roll that have returned
    const returned: Range[] = [];

    // Whether the script carries on past these statements (false once it has returned outright)
    const run = (body: Stmt[], range: Range | null, depth: number): boolean => {
        if (depth > 8) {
            throw new UnreadableScript('procs nested too deep');
        }
        for (const statement of body) {
            switch (statement.kind) {
                case 'if': {
                    const condition = truth(statement.cond);
                    if (typeof condition === 'boolean') {
                        const taken = condition ? statement.then : statement.else;
                        if (taken && !run(taken, range, depth)) {
                            return false;
                        }
                        break;
                    }
                    // A test on the roll: each side runs on its share, and a return there ends only that share
                    const inside = within(range, condition, false);
                    const outside = within(range, condition, true);
                    if (inside && !run(statement.then, inside, depth)) {
                        returned.push(inside);
                    }
                    if (outside && statement.else && !run(statement.else, outside, depth)) {
                        returned.push(outside);
                    }
                    break;
                }
                case 'assign': {
                    const value = statement.value;
                    if (value?.kind === 'call' && (value.name === 'random' || value.name === 'randominc') && value.args.length === 1) {
                        if (range) {
                            throw new UnreadableScript('a roll made inside part of another');
                        }
                        // random(N) is 0 to N-1, randominc(N) 0 to N
                        const of = number(value.args[0]) + (value.name === 'randominc' ? 1 : 0);
                        rolls.set(statement.name, { roll: ++rollCount, of });
                    } else if (value?.kind === 'num') {
                        values.set(statement.name, value.value);
                    } else if (value === undefined || (value.kind === 'word' && value.name === 'null')) {
                        // A declaration with nothing yet
                    } else {
                        throw new UnreadableScript(`cannot follow ${statement.name} = ${describe(value)}`);
                    }
                    break;
                }
                case 'return': {
                    if (statement.value) {
                        const items = statement.value.kind === 'tuple' ? statement.value.items : [statement.value];
                        const ref = refOf(items[0]);
                        if (ref) {
                            emit(ref, items[1], range);
                        }
                    }
                    return false;
                }
                case 'jump':
                    throw new UnreadableScript(`a jump to ${statement.label} inside a script`);
                case 'expr': {
                    const { expr } = statement;
                    if (expr.kind !== 'call') {
                        throw new UnreadableScript(`cannot read ${describe(expr)}`);
                    }
                    if (expr.name === 'gosub' || expr.name === 'session_log') {
                        break;
                    }
                    if (expr.name === 'obj_add') {
                        if (expr.args.length === 3) {
                            const ref = refOf(expr.args[1]);
                            if (ref) emit(ref, undefined, range);
                        } else if (expr.args.length === 4) {
                            const ref = refOf(expr.args[1]);
                            if (ref) emit(ref, expr.args[2], range);
                        } else {
                            throw new UnreadableScript(`cannot read ${describe(expr)}`);
                        }
                        break;
                    }
                    const clue = /^~trail_(easy|medium|hard)cluedrop$/.exec(expr.name);
                    if (clue) {
                        notes.add(
                            `its ${clue[1]} clue scroll (1/${number(expr.args[0])}) left out: who has one is set by tip.it's pages of October 2006`,
                        );
                        break;
                    }
                    if (expr.name === '~trail_checkmediumdrop') {
                        notes.add("a medium clue's key left out: it is the treasure trails' own");
                        break;
                    }
                    const proc = world.procs.get(expr.name);
                    if (proc && expr.args.length === 0) {
                        run(proc, range, depth + 1);
                        break;
                    }
                    throw new UnreadableScript(`cannot read ${describe(expr)}`);
                }
            }
        }
        return true;
    };

    run(body, null, 0);
    return { drops, notes: [...notes] };
};

/**
 * A script file's blocks: `[kind,name]` and the body under it, up to the next.
 */
export const scriptBlocks = (source: string): { kind: string; name: string; header: string; body: string }[] => {
    const blocks: { kind: string; name: string; header: string; body: string }[] = [];
    const pattern = /^\[(\w+),(\w+)\]([^\n]*)$/gm;
    const heads = [...source.matchAll(pattern)];
    heads.forEach((head, index) => {
        const end = index + 1 < heads.length ? heads[index + 1].index! : source.length;
        blocks.push({ kind: head[1], name: head[2], header: head[3], body: source.slice(head.index! + head[0].length, end) });
    });
    return blocks;
};
