import type { LiveRegistry } from '@engine/config/live-registry';
import { existsSync, readFileSync, writeFileSync } from 'fs';

/**
 * The one place a kind of cache content's ids are written down (items, NPCs): content names things by key, the client
 * and the protocol need numbers, and this says which is which, once and for good. A key no longer configured keeps
 * its entry, so its id is never given to something else, and an id a save or another client holds keeps its meaning.
 *
 * Numbers are generated, and none is reserved: a new key, whatever adds it (a config, a mod, a running server), takes
 * the lowest number no key holds, from the first past the game's own up to what the wire carries. Numbers held
 * outside the file (items a running server added, kept beside the quest canon) are held all the same.
 *
 * The file is generated and committed, because the assignment is part of the content. Read-only in CI and on the
 * deployed server, where an unregistered key is an error.
 */
export interface RegistryData<G extends string> {
    /** One past the highest id ever given here. Never decreases. */
    next_id: number;
    /**
     * Each built cache group's builds: the digest of a build's bytes to its version. Every configuration a server runs
     * (the deployed one's mods, a developer's) finds its own build here; a new build's version is past every one.
     */
    builds?: Partial<Record<G, Record<string, number>>>;
    /** Before `builds`: one version and digest per group, read as a one-build map and never written again. */
    versions?: Partial<Record<G, number>>;
    hash?: Partial<Record<G, string>>;
    ids: Record<string, number>;
}

/** What a version given without a build stands under (a registry seeded from the cache): no digest is this. */
export const SEEDED_BUILD = 'seeded';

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
    /** The first number a new key may take: the game's own run below it. */
    firstNew: number;
    /** No id reaches this: what the wire or the data carries ("item ids are 16 bits"). */
    idEnd: number;
    /** Why ids end there, for the message when they run out. */
    idEndWhy: string;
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
    return { ...data, builds: {}, hash: {}, ids: Object.fromEntries(Object.entries(data.ids).map(([key, id]) => [key, moved(id)])) };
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
    /** Numbers held outside the file (items a running server added): never given to a key here. */
    private heldElsewhere: (id: number) => boolean = () => false;
    /** The live layer beside the canon, where the deployed server records moves and the builds they make. */
    public liveLayer: LiveRegistry | null = null;
    /** Each group's builds: digest to version. */
    private readonly builds = new Map<G, Map<string, number>>();

    public constructor(
        protected readonly rules: RegistryRules<G>,
        data: RegistryData<G>,
        private readonly options: RegistryOptions = {},
    ) {
        if (options.shuffleSeed !== undefined) {
            data = shuffleIds(data, options.shuffleSeed);
        }
        this.nextId = data.next_id;
        for (const [group, builds] of Object.entries(data.builds ?? {}) as [G, Record<string, number>][]) {
            this.builds.set(group, new Map(Object.entries(builds)));
        }
        // A file from before builds: its one version, under its digest, or seeded when it has none
        for (const [group, version] of Object.entries(data.versions ?? {}) as [G, number][]) {
            if (!this.builds.has(group)) {
                this.builds.set(group, new Map([[data.hash?.[group] ?? SEEDED_BUILD, version]]));
            }
        }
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

    /** The live layer beside the canon (live-registry): the build versions a group past what it records. */
    public attachLive(layer: LiveRegistry): void {
        this.liveLayer = layer;
    }

    /** Tells the registry which numbers are held outside its file, so it never gives one of them to a key. */
    public holdElsewhere(held: (id: number) => boolean): void {
        this.heldElsewhere = held;
    }

    /** Whether a number is held, here or elsewhere. */
    public held(id: number): boolean {
        return this.byId.has(id) || this.heldElsewhere(id);
    }

    /** The id the next assigned key would get: the lowest no key holds, here or elsewhere, past the game's own. */
    public get nextFreeId(): number {
        return this.lowestFree();
    }

    /** The lowest number no key holds, from `from` (the first new one by default) up; throws when none is left. */
    public lowestFree(from = this.rules.firstNew, also: (id: number) => boolean = () => false): number {
        for (let id = Math.max(from, this.rules.firstNew); id < this.rules.idEnd; id++) {
            if (!this.held(id) && !also(id)) {
                return id;
            }
        }
        throw new Error(`No ${this.rules.kind.toLowerCase()} ids are left: ${this.rules.idEndWhy}.`);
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

    /** The key's id, giving it the lowest free one when the key is new. */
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
        const id = this.lowestFree();
        this.byKey.set(key, id);
        this.byId.set(id, key);
        this.nextId = Math.max(this.nextId, id + 1);
        this.changed = true;
        return id;
    }

    /**
     * Gives a key a particular id: the game's own as its cache numbers it, or one a running server gave (a live item,
     * folded into the files). The id must be free here.
     */
    public seed(key: string, id: number): void {
        const { kind } = this.rules;
        if (id < 0 || id >= this.rules.idEnd) {
            throw new Error(`${kind} ${key} cannot be seeded with id ${id}: ${this.rules.idEndWhy}.`);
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
        this.nextId = Math.max(this.nextId, id + 1);
        this.changed = true;
    }

    /**
     * Moves a key to another free id: a committed key whose number a running server gave another key (live-registry).
     * A writable registry records the move, to be saved and committed; a read-only one holds it in memory only.
     */
    public relocate(key: string, id: number): void {
        const from = this.byKey.get(key);
        if (from === undefined) {
            throw new Error(`${this.rules.kind} ${key} has no id to move.`);
        }
        const owner = this.byId.get(id);
        if (owner !== undefined && owner !== key) {
            throw new Error(`${this.rules.kind} id ${id} already belongs to ${owner}; ${key} cannot move there.`);
        }
        this.byId.delete(from);
        this.byKey.set(key, id);
        this.byId.set(id, key);
        this.nextId = Math.max(this.nextId, id + 1);
        if (!this.readonly) {
            this.changed = true;
        }
    }

    /** The version a build with these bytes has, when it was recorded. */
    public versionOf(group: G, hash: string): number | undefined {
        return this.builds.get(group)?.get(hash);
    }

    /** The highest version the group has had: a new build's is past it. */
    public latestVersion(group: G): number {
        return Math.max(0, ...(this.builds.get(group)?.values() ?? []));
    }

    /** Records a build: its digest and its version. */
    public setBuild(group: G, version: number, hash: string): void {
        if (!this.builds.has(group)) {
            this.builds.set(group, new Map());
        }
        this.builds.get(group)!.set(hash, version);
        // A read-only registry holds it for this run; its live layer records it (build-cache)
        if (!this.readonly) {
            this.changed = true;
        }
    }

    public toJSON(): RegistryData<G> {
        const ids = Object.fromEntries([...this.byKey.entries()].sort((a, b) => a[1] - b[1]));
        const builds = Object.fromEntries(
            [...this.builds].map(([group, recorded]) => [group, Object.fromEntries([...recorded].sort((a, b) => a[1] - b[1]))]),
        ) as Partial<Record<G, Record<string, number>>>;
        return { next_id: this.nextId, builds, ids };
    }

    public save(path: string): void {
        if (this.readonly) {
            throw new Error(`The ${this.rules.kind.toLowerCase()} registry is read-only here.`);
        }
        writeFileSync(path, `${JSON.stringify(this.toJSON(), null, 4)}\n`);
        this.changed = false;
    }
}
