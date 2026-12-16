import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'fs';
import { dirname, join, relative, sep } from 'path';
import type { ItemConfiguration, ItemDetails } from '@engine/config/item-config';
import { type ItemEdit, NOT_LIVE_CACHE, editProblems, modelProblems, overlayConfig } from '@engine/config/item-edits';
import { LIVE_STATIC_ITEM_IDS } from '@engine/config/item-registry';

/**
 * Static (`rs:`) items added on a running server (`item_add`, CACHE-DATA-PLAN.md phase 9b), kept beside the quest
 * canon (`item-additions.json`) and nowhere else: they are live-only, never committed item data, until someone runs
 * `items fold-additions` on a pulled copy, which nothing does by itself (a deploy never does).
 *
 * Each item is a full raw config, as an entry in data/config/items would be: a clone is copied whole when it is made,
 * so a later change to its source never changes it. Its id comes from the live range (20000 - 29999), above every id
 * the registry's counter hands out. `ids` is append-only, as quest items' ids.json is: an id once given is that key's
 * forever, because saves and clients may hold it, even after the fold has moved its config into the files.
 */

export interface ItemAddition {
    /** The file under data/config/items the fold puts it in: `added/<namespace>.json`. */
    file: string;
    config: ItemConfiguration;
    /** The account it was made by or for, as given; its key's namespace is made from it. */
    owner?: string;
    /** Who made it (the keeper, the operator), when the request said. */
    by?: string;
    /** When it was made, ISO 8601. */
    created?: string;
}

export interface ItemAdditionsData {
    next: number;
    ids: Record<string, number>;
    items: Record<string, ItemAddition>;
    /**
     * Keys an item had before a rename, to the key it has now: a save that names the old key loads the item. Kept for
     * good, as ids are.
     */
    aliases?: Record<string, string>;
}

/** The note a noted item brings, with an id of its own. */
export const NOTED_SUFFIX = ':noted';

const empty = (): ItemAdditionsData => ({ next: LIVE_STATIC_ITEM_IDS.first, ids: {}, items: {}, aliases: {} });

export class ItemAdditions {
    private readonly byKey = new Map<string, number>();
    private readonly byId = new Map<number, string>();
    private items: Record<string, ItemAddition> = {};
    private readonly aliasOf = new Map<string, string>();
    private next = LIVE_STATIC_ITEM_IDS.first;

    private constructor(private readonly path: string | null) {}

    public static load(path: string | null): ItemAdditions {
        const additions = new ItemAdditions(path);
        additions.reload();
        return additions;
    }

    public static from(data: ItemAdditionsData): ItemAdditions {
        const additions = new ItemAdditions(null);
        additions.merge(data);
        return additions;
    }

    private static read(path: string | null): ItemAdditionsData {
        return path && existsSync(path) ? { ...empty(), ...(JSON.parse(readFileSync(path, 'utf8')) as ItemAdditionsData) } : empty();
    }

    /**
     * Takes in another copy (the file again, after a canon push or pull): ids the two share must agree, and the union
     * of ids and items is kept, so an older copy written over a newer one loses nothing this server knows.
     * @throws when a key has two ids or an id two keys, as the quest item ledger does.
     */
    public merge(data: ItemAdditionsData): void {
        for (const [from, to] of Object.entries(data.aliases ?? {})) {
            const known = this.aliasOf.get(from);
            if (known !== undefined && known !== to) {
                throw new Error(`The item additions disagree with themselves: ${from} was renamed ${to} there but ${known} here.`);
            }
            this.aliasOf.set(from, to);
            this.forgetKey(from);
        }
        // A copy from before a rename names the item by its old key: read it as the key it has now.
        const current = (key: string): string => this.current(key);
        const ids = Object.entries(data.ids ?? {}).map(([key, id]) => [current(key), id] as [string, number]);
        const items = Object.fromEntries(Object.entries(data.items ?? {}).map(([key, item]) => [current(key), item]));
        for (const [key, id] of ids) {
            const known = this.byKey.get(key);
            const owner = this.byId.get(id);
            if ((known !== undefined && known !== id) || (owner !== undefined && owner !== key)) {
                throw new Error(
                    `The item additions disagree with themselves: ${key} is ${id} there but ${known ?? '(none)'} here, ` +
                        `and ${id} is ${owner ?? '(none)'} here. Find which copy is right before anything else loads.`,
                );
            }
            if (id < LIVE_STATIC_ITEM_IDS.first || id >= LIVE_STATIC_ITEM_IDS.end) {
                throw new Error(
                    `The item additions give ${key} id ${id}, outside ${LIVE_STATIC_ITEM_IDS.first} to ${LIVE_STATIC_ITEM_IDS.end - 1}.`,
                );
            }
            this.byKey.set(key, id);
            this.byId.set(id, key);
            this.next = Math.max(this.next, id + 1);
        }
        this.items = { ...this.items, ...items };
        this.next = Math.max(this.next, data.next ?? LIVE_STATIC_ITEM_IDS.first);
    }

    /** The key an item has now: `key` itself, or what it was renamed to (through any number of renames). */
    public current(key: string): string {
        let at = key;
        for (let seen = 0; this.aliasOf.has(at) && seen < this.aliasOf.size; seen++) {
            at = this.aliasOf.get(at)!;
        }
        return at;
    }

    /** Old keys to the key each was renamed to. */
    public aliases(): Record<string, string> {
        return Object.fromEntries(this.aliasOf);
    }

    private forgetKey(key: string): void {
        const id = this.byKey.get(key);
        if (id !== undefined) {
            this.byKey.delete(key);
            this.byId.delete(id);
        }
        delete this.items[key];
    }

    /** Reads the file again and merges it in. */
    public reload(): void {
        this.merge(ItemAdditions.read(this.path));
    }

    public has(key: string): boolean {
        return this.byKey.has(key);
    }

    public idOf(key: string): number | undefined {
        return this.byKey.get(key);
    }

    /** Every key ever given an id here, notes included, with its id. */
    public ids(): Record<string, number> {
        return Object.fromEntries(this.byKey);
    }

    /** The items still held here (not yet folded), by key. */
    public all(): Record<string, ItemAddition> {
        return { ...this.items };
    }

    /**
     * The ids `key` (and its note, when `noted`) would get, skipping any `taken` says is in use: what `add` gives, for
     * judging the item before anything is written.
     */
    public peek(key: string, noted: boolean, taken: (id: number) => boolean): Record<string, number> {
        const out: Record<string, number> = {};
        let next = this.next;
        for (const each of noted ? [key, `${key}${NOTED_SUFFIX}`] : [key]) {
            while (taken(next) || this.byId.has(next)) {
                next++;
            }
            if (next >= LIVE_STATIC_ITEM_IDS.end) {
                throw new Error(`No ids are left for items added live (${LIVE_STATIC_ITEM_IDS.first} to ${LIVE_STATIC_ITEM_IDS.end - 1}).`);
            }
            out[each] = next++;
        }
        return out;
    }

    /**
     * Gives an item added here, and its note, a new key, keeping their ids; the old keys become aliases of the new, so
     * a save that names them still loads the item. `addition` is the item's entry under its new key.
     */
    public rename(from: string, to: string, addition: ItemAddition): void {
        this.reload();
        if (!this.items[from] || this.byKey.get(from) === undefined) {
            throw new Error(`${from} is not an item added live and not folded`);
        }
        if (this.byKey.has(to) || this.aliasOf.has(to)) {
            throw new Error(`${to} is, or was, an item's key`);
        }
        const aliases: Record<string, string> = { [from]: to };
        const ids: Record<string, number> = { [to]: this.byKey.get(from)! };
        const note = this.byKey.get(`${from}${NOTED_SUFFIX}`);
        if (note !== undefined) {
            aliases[`${from}${NOTED_SUFFIX}`] = `${to}${NOTED_SUFFIX}`;
            ids[`${to}${NOTED_SUFFIX}`] = note;
        }
        this.merge({ next: this.next, ids: {}, items: {}, aliases });
        this.merge({ next: this.next, ids, items: { [to]: addition } });
        this.save();
    }

    /** Records the item and the ids `peek` gave it, and writes the file. */
    public add(key: string, addition: ItemAddition, ids: Record<string, number>): void {
        // What is on disk first: another writer's entries are kept, and a disagreement stops this before an id is spent.
        this.reload();
        if (this.byKey.has(key)) {
            throw new Error(`${key} was already added.`);
        }
        this.merge({ next: this.next, ids, items: { [key]: addition } });
        this.save();
    }

    public toJSON(): ItemAdditionsData {
        return {
            next: this.next,
            ids: Object.fromEntries([...this.byKey].sort((a, b) => a[1] - b[1])),
            items: this.items,
            aliases: Object.fromEntries(this.aliasOf),
        };
    }

    private save(): void {
        if (!this.path) {
            return;
        }
        mkdirSync(dirname(this.path), { recursive: true });
        const temporary = `${this.path}.tmp`;
        writeFileSync(temporary, `${JSON.stringify(this.toJSON(), null, 4)}\n`);
        renameSync(temporary, this.path);
    }
}

/**
 * Key namespaces the code gives a meaning of its own: the game's items (`rs:`), quest items (`dq:`), and the kinds of
 * thing the harness names (`item:0`, `npc:…`). An account whose name makes one of them cannot own live items.
 */
export const RESERVED_NAMESPACES = ['rs', 'dq', 'item', 'npc', 'object', 'ground', 'widget', 'player'];
/** An item's own part of a live key, its slug: snake case, without a `:suffix` (variations, notes and stack sizes). */
const SLUG_PATTERN = /^[a-z0-9_]+$/;
/** A namespace: an account name made into a key part. Not starting with `_`: item files read `___` keys as comments. */
const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9_]*$/;
const MAX_NAME_LENGTH = 40;

/**
 * The key namespace for an account: its name lowercased, with a space, or anything else a key part cannot hold, as
 * `_` (as the client's base-37 names do, where "a b" and "a_b" are one name). `hattifnatth_` stays as it is, and `1`
 * is `1`. Null when the name makes no namespace, or a reserved one.
 */
export const ownerNamespace = (account: string): string | null => {
    const namespace = (account ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_');
    return NAMESPACE_PATTERN.test(namespace) && !RESERVED_NAMESPACES.includes(namespace) ? namespace : null;
};

/** Where the fold puts an owner's items: a file of their own, never a native item's. */
export const additionFile = (namespace: string): string => `added/${namespace}.json`;

/** The namespace of a key (`promises` of `promises:hennings_whip`). */
export const keyNamespace = (key: string): string => key.slice(0, Math.max(0, key.indexOf(':')));

/**
 * What `item_add` asks for: the item `<owner's namespace>:<slug>`, made as a copy of `clone` with `edit` laid over it,
 * or from a full `config`. `by` says who made it, for the ledger.
 */
export interface AdditionRequest {
    owner: string;
    /** The key's own part, snake case: owner `promises` and slug `hennings_whip` make `promises:hennings_whip`. */
    slug: string;
    clone?: string;
    config?: ItemConfiguration;
    edit?: ItemEdit;
    by?: string;
}

/** The key `request` asks for, or why it makes none. */
export const additionKey = (owner: string, slug: string): { key: string | null; error?: string } => {
    const namespace = ownerNamespace(owner);
    if (!namespace) {
        return {
            key: null,
            error: `"${owner}" makes no namespace for items: an account name, not one of ${RESERVED_NAMESPACES.join(', ')}, not starting with _`,
        };
    }
    if (!SLUG_PATTERN.test(slug ?? '')) {
        return { key: null, error: `"${slug}" is not an item's slug: snake case, without a :suffix` };
    }
    return { key: `${namespace}:${slug}` };
};

export interface AdditionContext {
    /** data/config/items */
    itemsDir: string;
    /** True for a key the registry has ever had: it is never given to a second item. */
    registered: (key: string) => boolean;
    additions: ItemAdditions;
    items: Record<string, ItemDetails>;
    modelCount: number;
}

/** A top-level entry of an item file, with the file it is in (relative to the items folder). */
export const findRawItem = (itemsDir: string, key: string): { file: string; config: ItemConfiguration } | null => {
    const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
            entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith('.json') ? [join(dir, entry.name)] : [],
        );
    for (const path of walk(itemsDir)) {
        const configs = JSON.parse(readFileSync(path, 'utf8')) as Record<string, ItemConfiguration>;
        if (key !== 'presets' && Object.hasOwn(configs, key)) {
            return { file: relative(itemsDir, path).split(sep).join('/'), config: configs[key] };
        }
    }
    return null;
};

/**
 * The addition `request` makes, or what is wrong with it, before any id is spent. A clone is copied whole from its
 * source's raw config (an item file's entry, or another addition), without its variations; the stats and the rest
 * are judged once the loader has made the item (`liveItemProblems`).
 */
export const prepareAddition = (
    request: AdditionRequest,
    context: AdditionContext,
): { addition: ItemAddition | null; errors: string[] } => {
    const errors: string[] = [];
    const { clone, config, edit } = request;
    const { key, error } = additionKey(request.owner, request.slug);
    if (!key) {
        errors.push(error!);
    } else if (context.registered(key) || context.registered(`${key}${NOTED_SUFFIX}`) || context.additions.aliases()[key] !== undefined) {
        errors.push(`${key} is, or was, an item's key: a key is never given to a second item`);
    } else if (context.additions.has(key)) {
        errors.push(`${key} was already added; change it with item_edit`);
    }
    if ((clone === undefined) === (config === undefined)) {
        errors.push('give exactly one of clone (an item to copy) and config (a full item config)');
        return { addition: null, errors };
    }
    if (config !== undefined && edit !== undefined) {
        errors.push('a full config needs no edit: write the config as it should be');
    }

    let raw: { file: string; config: ItemConfiguration } | null = null;
    if (clone !== undefined) {
        const added = context.additions.all()[clone];
        raw = added ? { file: added.file, config: added.config } : findRawItem(context.itemsDir, clone);
        if (!raw || !context.items[clone]) {
            errors.push(`${clone} is not an item's own entry to copy (a note, a stack size or a variation is not)`);
            return { addition: null, errors };
        }
        errors.push(...editProblems(clone, edit ?? {}, context.items, context.modelCount));
    }
    const copy = JSON.parse(JSON.stringify(raw ? raw.config : config)) as ItemConfiguration & Record<string, unknown>;
    delete copy.variations;
    const made = (edit ? overlayConfig(copy, edit) : copy) as ItemConfiguration & { cache?: Record<string, unknown> };
    const cache = made.cache;
    if (!cache) {
        errors.push('an item needs a cache block: what the client draws and offers');
    } else {
        for (const [field, reason] of Object.entries(NOT_LIVE_CACHE)) {
            if (field !== 'noted' && field !== 'stackable' && cache[field] !== undefined) {
                errors.push(`cache.${field} cannot be part of a live item: ${reason}`);
            }
        }
        const name = cache.name;
        if (typeof name !== 'string' || name.length === 0 || name.length > MAX_NAME_LENGTH) {
            errors.push(`cache.name is 1 to ${MAX_NAME_LENGTH} characters`);
        }
        errors.push(...modelProblems(cache, context.modelCount));
    }
    if (errors.length || !key) {
        return { addition: null, errors };
    }
    const addition: ItemAddition = {
        file: additionFile(keyNamespace(key)),
        config: made,
        owner: request.owner,
        ...(request.by ? { by: request.by } : {}),
        created: new Date().toISOString(),
    };
    return { addition, errors };
};
