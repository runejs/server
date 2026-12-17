import { existsSync, readFileSync, writeFileSync } from 'fs';

/**
 * The one place a kind of cache content's ids are written down (items, NPCs): content names things by key, the client
 * and the protocol need numbers, and this says which is which, once and for good. A key no longer configured keeps
 * its entry, so its id is never given to something else, and an id a save or another client holds keeps its meaning.
 *
 * The file is generated (a new key gets the next id from the counter) and committed, because the assignment is part
 * of the content. Read-only in CI and on the deployed server, where an unregistered key is an error.
 */
export interface RegistryData<G extends string> {
    /** The id the next new key gets. Never decreases. */
    next_id: number;
    /** The version of each built cache group, bumped by the build when the group's bytes change. */
    versions: Record<G, number>;
    /** A digest of each built group's bytes, so an unchanged config produces an unchanged cache. */
    hash: Partial<Record<G, string>>;
    ids: Record<string, number>;
}

export interface RegistryOptions {
    /** Refuse to assign ids; an unregistered key throws. */
    readonly?: boolean;
    /**
     * The id shuffle test: every id from 1 to below `next_id` is given to another key by a permutation seeded with
     * this number. Nothing may depend on which id a thing has, so the server, the build and the tests must behave the
     * same. The registry is then read-only and never saved; the build may still write a cache from it. Id 0 stays put:
     * code still treats a 0 id as "none".
     */
    shuffleSeed?: number;
}

/** What differs between one kind's registry and another's. */
export interface RegistryRules<G extends string> {
    /** "Item", "NPC": how its messages name what it numbers. */
    kind: string;
    /** The built group its versions and hash describe. */
    group: G;
    /** The counter stops here: ids from it up are handed out some other way. */
    counterEnd: number;
    /** Who those ids are for, as "items added on a running server". */
    counterEndFor: string;
    /** Ids at or above this cannot be seeded either. */
    seedEnd: number;
    /** How a missing registry file is made. */
    seededBy: string;
}

/** A small seeded generator (mulberry32), so a shuffle can be repeated from its seed. */
const seededRandom = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Gives every id from 1 to below `next_id` another, by a seeded Fisher-Yates permutation. */
export const shuffleIds = <G extends string>(data: RegistryData<G>, seed: number): RegistryData<G> => {
    const random = seededRandom(seed);
    const order = Array.from({ length: Math.max(0, data.next_id - 1) }, (_, i) => i + 1);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const moved = (id: number) => (id >= 1 && id < data.next_id ? order[id - 1] : id);
    return { ...data, hash: {}, ids: Object.fromEntries(Object.entries(data.ids).map(([key, id]) => [key, moved(id)])) };
};

/** A registry file's contents; a missing file is an error, since a registry without one would hand out ids from zero. */
export const readRegistryData = <G extends string>(path: string, rules: RegistryRules<G>): RegistryData<G> => {
    if (!existsSync(path)) {
        throw new Error(`No ${rules.kind.toLowerCase()} registry at ${path}. ${rules.seededBy}`);
    }
    return JSON.parse(readFileSync(path, 'utf8')) as RegistryData<G>;
};

export class KeyRegistry<G extends string> {
    private readonly byKey = new Map<string, number>();
    private readonly byId = new Map<number, string>();
    private nextId: number;
    private changed = false;
    public versions: Record<G, number>;
    public hash: Partial<Record<G, string>>;

    public constructor(
        protected readonly rules: RegistryRules<G>,
        data: RegistryData<G>,
        private readonly options: RegistryOptions = {},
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
                throw new Error(`${rules.kind} registry gives id ${id} to both ${other} and ${key}.`);
            }
            this.byKey.set(key, id);
            this.byId.set(id, key);
        }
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

    /** One past the highest id any key has: the counter's, or a seeded id above it. */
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

    /** The key's id, assigning the next free one when the key is new (skipping any a seeded key holds). */
    public assign(key: string): number {
        const existing = this.byKey.get(key);
        if (existing !== undefined) {
            return existing;
        }
        const { kind } = this.rules;
        if (this.options.readonly) {
            throw new Error(
                `${kind} ${key} has no id in the registry, and the registry is read-only here. Boot the server locally and commit the registry.`,
            );
        }
        while (this.byId.has(this.nextId)) {
            this.nextId++;
        }
        if (this.nextId >= this.rules.counterEnd) {
            throw new Error(
                `${kind} ${key} would get id ${this.nextId}; ids from ${this.rules.counterEnd} are for ${this.rules.counterEndFor}.`,
            );
        }
        const id = this.nextId++;
        this.byKey.set(key, id);
        this.byId.set(id, key);
        this.changed = true;
        return id;
    }

    /** Whether a source number can be kept: past the native range, below the counter's end, and held by no key. */
    public canKeep(proposed: number | undefined, nativeEnd: number): proposed is number {
        return proposed !== undefined && proposed >= nativeEnd && proposed < this.rules.counterEnd && !this.byId.has(proposed);
    }

    /**
     * Gives each key its id, the keepers first: every key whose source number is free takes it before any clash is
     * numbered, so a clash's new number (above every number given) never takes a number another key brings.
     */
    public assignAllKeeping(entries: { key: string; proposed: number | undefined }[], nativeEnd: number): void {
        const keepers = entries.filter(({ key, proposed }) => this.idOf(key) === undefined && this.canKeep(proposed, nativeEnd));
        for (const { key, proposed } of keepers) {
            this.assignKeeping(key, proposed, nativeEnd);
        }
        for (const { key, proposed } of entries) {
            this.assignKeeping(key, proposed, nativeEnd);
        }
    }

    /**
     * The key's id, keeping `proposed` (its source's number, docs/MODS.md#numbering) when it is past the native range
     * (`nativeEnd`), below the counter's end and held by no key; else the counter's next, above every number given.
     */
    public assignKeeping(key: string, proposed: number | undefined, nativeEnd: number): number {
        const existing = this.byKey.get(key);
        if (existing !== undefined) {
            return existing;
        }
        if (this.canKeep(proposed, nativeEnd)) {
            if (this.options.readonly) {
                return this.assign(key);
            }
            this.seed(key, proposed);
            return proposed;
        }
        return this.assign(key);
    }

    /**
     * Gives a key a particular id, as an import does when seeding from a cache. The id must be free. One below the
     * counter's end moves the counter past it; one above (a live-born item, folded) leaves it where it is.
     */
    public seed(key: string, id: number): void {
        const { kind } = this.rules;
        if (id >= this.rules.seedEnd) {
            throw new Error(
                `${kind} ${key} cannot be seeded with id ${id}; static ${kind.toLowerCase()} ids end below ${this.rules.seedEnd}.`,
            );
        }
        const owner = this.byId.get(id);
        if (owner !== undefined && owner !== key) {
            throw new Error(`${kind} id ${id} already belongs to ${owner}; it cannot also be ${key}.`);
        }
        const current = this.byKey.get(key);
        if (current !== undefined && current !== id) {
            throw new Error(`${kind} ${key} is already id ${current}; it cannot also be ${id}.`);
        }
        this.byKey.set(key, id);
        this.byId.set(id, key);
        if (id >= this.nextId && id < this.rules.counterEnd) {
            this.nextId = id + 1;
        }
        this.changed = true;
    }

    public setBuild(group: G, version: number, hash: string): void {
        this.versions[group] = version;
        this.hash[group] = hash;
        this.changed = true;
    }

    public toJSON(): RegistryData<G> {
        const ids = Object.fromEntries([...this.byKey.entries()].sort((a, b) => a[1] - b[1]));
        return { next_id: this.nextId, versions: { ...this.versions }, hash: { ...this.hash }, ids };
    }

    public save(path: string): void {
        if (this.readonly) {
            throw new Error(`The ${this.rules.kind.toLowerCase()} registry is read-only here.`);
        }
        writeFileSync(path, `${JSON.stringify(this.toJSON(), null, 4)}\n`);
        this.changed = false;
    }
}
