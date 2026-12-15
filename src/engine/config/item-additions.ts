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
    /** The file under data/config/items the fold puts it in. */
    file: string;
    config: ItemConfiguration;
}

export interface ItemAdditionsData {
    next: number;
    ids: Record<string, number>;
    items: Record<string, ItemAddition>;
}

/** The note a noted item brings, with an id of its own. */
export const NOTED_SUFFIX = ':noted';

const empty = (): ItemAdditionsData => ({ next: LIVE_STATIC_ITEM_IDS.first, ids: {}, items: {} });

export class ItemAdditions {
    private readonly byKey = new Map<string, number>();
    private readonly byId = new Map<number, string>();
    private items: Record<string, ItemAddition> = {};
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
        for (const [key, id] of Object.entries(data.ids ?? {})) {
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
        this.items = { ...this.items, ...(data.items ?? {}) };
        this.next = Math.max(this.next, data.next ?? LIVE_STATIC_ITEM_IDS.first);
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

/** A new live item's key: `rs:` and snake case, without a `:suffix` (those are variations, notes and stack sizes). */
export const ADDED_KEY_PATTERN = /^rs:[a-z0-9_]+$/;
const FILE_PATTERN = /^[a-z0-9_-]+(\/[a-z0-9_-]+)*\.json$/;
/** Where the fold puts an item made from a full config when the request names no file. */
export const DEFAULT_ADDITION_FILE = 'added.json';
const MAX_NAME_LENGTH = 40;

/** What `item_add` asks for: a new key, made as a copy of `clone` with `edit` laid over it, or from a full `config`. */
export interface AdditionRequest {
    key: string;
    clone?: string;
    config?: ItemConfiguration;
    edit?: ItemEdit;
    file?: string;
}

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
    const { key, clone, config, edit } = request;
    if (!ADDED_KEY_PATTERN.test(key ?? '')) {
        errors.push(`"${key}" is not a new item's key: rs: and snake case, without a :suffix`);
    } else if (context.registered(key) || context.registered(`${key}${NOTED_SUFFIX}`)) {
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
    if (request.file !== undefined && (!FILE_PATTERN.test(request.file) || request.file.split('/').includes('imported'))) {
        errors.push(`file "${request.file}" is not an item file path (like equipment/whips.json; not under imported/)`);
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
    if (errors.length) {
        return { addition: null, errors };
    }
    return { addition: { file: request.file ?? raw?.file ?? DEFAULT_ADDITION_FILE, config: made }, errors };
};
