import { existsSync, readFileSync, writeFileSync } from 'fs';

/**
 * The one place an item id is written down. Content refers to items by key; the client and the protocol need a
 * 16-bit id; this file says which is which, and once it has said so it never changes its mind. A key that is no
 * longer configured keeps its entry, so its id is never given to something else, and an id a player's save or
 * another client still holds keeps meaning what it meant.
 *
 * The file is generated: the loader adds a key it has never seen with the next free id and saves. It is also
 * committed, because the assignment is part of the content. In CI the registry is read-only and an unregistered
 * key is an error, which is how an uncommitted assignment is caught.
 */
export interface ItemRegistryData {
    /** The id the next new key gets. Never decreases. */
    next_id: number;
    /** The version of each built cache group, bumped by the build when the group's bytes change. */
    versions: { items: number };
    /** A digest of each built group's bytes, so an unchanged config produces an unchanged cache. */
    hash: { items?: string };
    ids: Record<string, number>;
}

/**
 * Ids below this are the static items in data/config/items, assigned here and committed. Ids from it up belong to
 * items a running server adds (quest items, from their own ledger), so a static item added later can never take an
 * id a live server has already handed out.
 */
export const STATIC_ITEM_ID_LIMIT = 30000;

/**
 * Static items born on a running server (`item_add`, item-additions.json): their ids, and the same ids once someone
 * folds them into the files. The registry's own counter stops below this, so an item a developer adds in git and one
 * added live can never take the same id, whichever reaches git first.
 */
export const LIVE_STATIC_ITEM_IDS = { first: 20000, end: STATIC_ITEM_ID_LIMIT };

export interface ItemRegistryOptions {
    /** Refuse to assign ids; an unregistered key throws. */
    readonly?: boolean;
    /**
     * The id shuffle test: every id from 1 to below `next_id` is given to another key by a permutation seeded with
     * this number. Nothing may depend on which id an item has, so the server, the build and the tests must behave the
     * same. The registry is then read-only and never saved; the build may still write a cache from it. Id 0 stays put:
     * code still treats a 0 item id as "no item" (findItem among it).
     */
    shuffleSeed?: number;
}

/**
 * The registry options the environment asks for: read-only in CI and on the deployed server
 * (RUNEJS_REGISTRY_READONLY=1), shuffled for the id shuffle test (RUNEJS_ITEM_ID_SHUFFLE=<seed>).
 */
export const registryOptionsFromEnv = (): ItemRegistryOptions => ({
    readonly: process.env.RUNEJS_REGISTRY_READONLY === '1' || Boolean(process.env.CI),
    shuffleSeed: process.env.RUNEJS_ITEM_ID_SHUFFLE ? Number(process.env.RUNEJS_ITEM_ID_SHUFFLE) : undefined,
});

/** A small seeded generator (mulberry32), so a shuffle can be repeated from its seed. */
const seededRandom = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Gives every id from 1 to below `nextId` another, by a seeded Fisher-Yates permutation. */
export const shuffleIds = (data: ItemRegistryData, seed: number): ItemRegistryData => {
    const random = seededRandom(seed);
    const order = Array.from({ length: Math.max(0, data.next_id - 1) }, (_, i) => i + 1);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const moved = (id: number) => (id >= 1 && id < data.next_id ? order[id - 1] : id);
    return { ...data, hash: {}, ids: Object.fromEntries(Object.entries(data.ids).map(([key, id]) => [key, moved(id)])) };
};

export class ItemRegistry {
    private readonly byKey = new Map<string, number>();
    private readonly byId = new Map<number, string>();
    private nextId: number;
    private changed = false;

    public constructor(
        data: ItemRegistryData = { next_id: 0, versions: { items: 0 }, hash: {}, ids: {} },
        private readonly options: ItemRegistryOptions = {},
    ) {
        if (options.shuffleSeed !== undefined) {
            data = shuffleIds(data, options.shuffleSeed);
        }
        this.nextId = data.next_id;
        this.versions = { ...data.versions };
        this.hash = { ...data.hash };
        for (const [key, id] of Object.entries(data.ids)) {
            const other = this.byId.get(id);
            if (other !== undefined) {
                throw new Error(`Item registry gives id ${id} to both ${other} and ${key}.`);
            }
            this.byKey.set(key, id);
            this.byId.set(id, key);
        }
    }

    public versions: { items: number };
    public hash: { items?: string };

    /**
     * Reads the registry file. A missing file is an error: the registry is seeded by `items import-cache`, and a
     * server without one would hand out ids from zero.
     */
    public static load(path: string, options: ItemRegistryOptions = {}): ItemRegistry {
        if (!existsSync(path)) {
            throw new Error(`No item registry at ${path}. Run 'npm run items -- import-cache' to seed it from the cache.`);
        }
        return new ItemRegistry(JSON.parse(readFileSync(path, 'utf8')) as ItemRegistryData, options);
    }

    public get readonly(): boolean {
        return Boolean(this.options.readonly) || this.shuffled;
    }

    /** True for the id shuffle test's registry, which is never saved and may build a cache of its own. */
    public get shuffled(): boolean {
        return this.options.shuffleSeed !== undefined;
    }

    /** True once a key has been assigned or a version or hash updated since loading. */
    public get dirty(): boolean {
        return this.changed;
    }

    public get size(): number {
        return this.byKey.size;
    }

    /** The id the next assigned key would get. */
    public get nextFreeId(): number {
        return this.nextId;
    }

    /** One past the highest id any key has: the counter's, or a live-born item's above it once folded. */
    public get idEnd(): number {
        let end = this.nextId;
        for (const id of this.byId.keys()) {
            end = Math.max(end, id + 1);
        }
        return end;
    }

    public idOf(key: string): number | undefined {
        return this.byKey.get(key);
    }

    public keyOf(id: number): string | undefined {
        return this.byId.get(id);
    }

    public has(key: string): boolean {
        return this.byKey.has(key);
    }

    public keys(): string[] {
        return [...this.byKey.keys()];
    }

    /**
     * The key's id, assigning the next free one when the key is new.
     */
    public assign(key: string): number {
        const existing = this.byKey.get(key);
        if (existing !== undefined) {
            return existing;
        }
        if (this.options.readonly) {
            throw new Error(
                `Item ${key} has no id in the registry, and the registry is read-only here. Boot the server locally and commit the registry.`,
            );
        }
        if (this.nextId >= LIVE_STATIC_ITEM_IDS.first) {
            throw new Error(
                `Item ${key} would get id ${this.nextId}; ids from ${LIVE_STATIC_ITEM_IDS.first} are for items added on a running server.`,
            );
        }
        const id = this.nextId++;
        this.byKey.set(key, id);
        this.byId.set(id, key);
        this.changed = true;
        return id;
    }

    /**
     * Gives a key a particular id, as the import does when seeding from the cache and the fold does for an item added
     * live (whose id is in the live range, and leaves the counter where it is). The id must be free.
     */
    public seed(key: string, id: number): void {
        if (id >= STATIC_ITEM_ID_LIMIT) {
            throw new Error(`Item ${key} cannot be seeded with id ${id}; static item ids end below ${STATIC_ITEM_ID_LIMIT}.`);
        }
        const owner = this.byId.get(id);
        if (owner !== undefined && owner !== key) {
            throw new Error(`Item id ${id} already belongs to ${owner}; it cannot also be ${key}.`);
        }
        const current = this.byKey.get(key);
        if (current !== undefined && current !== id) {
            throw new Error(`Item ${key} is already id ${current}; it cannot also be ${id}.`);
        }
        this.byKey.set(key, id);
        this.byId.set(id, key);
        if (id >= this.nextId && id < LIVE_STATIC_ITEM_IDS.first) {
            this.nextId = id + 1;
        }
        this.changed = true;
    }

    public setBuild(group: 'items', version: number, hash: string): void {
        this.versions[group] = version;
        this.hash[group] = hash;
        this.changed = true;
    }

    public toJSON(): ItemRegistryData {
        const ids = Object.fromEntries([...this.byKey.entries()].sort((a, b) => a[1] - b[1]));
        return { next_id: this.nextId, versions: { ...this.versions }, hash: { ...this.hash }, ids };
    }

    public save(path: string): void {
        if (this.readonly) {
            throw new Error('The item registry is read-only here.');
        }
        writeFileSync(path, `${JSON.stringify(this.toJSON(), null, 4)}\n`);
        this.changed = false;
    }
}
