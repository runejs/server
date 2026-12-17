import { join } from 'path';
import { KeyRegistry, type RegistryData, type RegistryOptions, type RegistryRules, readRegistryData } from '@engine/config/key-registry';

/**
 * The registries of the cache kinds a mod brings as raw files (docs/MODS.md#numbering): models, frame groups, framemaps,
 * sequences, songs and jingles (archives 6 and 11), and varbits and varps (config groups 14 and 16). The 435's own are named by number, `rs:model/1234`, and hold no entries; a mod's are keyed in its
 * namespace and numbered from the source's number where it is free, else the counter's next above the 435's.
 */
export type CacheKind = 'models' | 'frames' | 'framemaps' | 'sequences' | 'songs' | 'jingles' | 'varbits' | 'varps' | 'spotanims';

interface KindRules {
    /** What the 435 cache has: 0 to this, less one. */
    native: number;
    /** Ids from here up do not fit the kind's id on the wire or in data. */
    end: number;
    /** How a 435 one is named where a key is wanted. */
    prefix: string;
}

export const CACHE_KINDS: Record<CacheKind, KindRules> = {
    models: { native: 19340, end: 65536, prefix: 'rs:model/' },
    frames: { native: 1341, end: 65536, prefix: 'rs:frames/' },
    framemaps: { native: 1202, end: 65536, prefix: 'rs:framemap/' },
    sequences: { native: 5108, end: 65536, prefix: 'rs:sequence/' },
    // The game's songs and jingles are keyed by name (song-registry), so their prefixes name nothing a config uses
    songs: { native: 647, end: 65536, prefix: 'rs:song/' },
    jingles: { native: 234, end: 65536, prefix: 'rs:jingle/' },
    // Config groups 14 and 16 (M6); the 435 client keeps 2000 varps
    varbits: { native: 2866, end: 65536, prefix: 'rs:varbit/' },
    varps: { native: 911, end: 2000, prefix: 'rs:varp/' },
    // Config group 13, the graphics played at a tile, on an actor or in flight (M7)
    spotanims: { native: 877, end: 65536, prefix: 'rs:spotanim/' },
};

const rules = (kind: CacheKind): RegistryRules<CacheKind> => ({
    kind: `${kind.charAt(0).toUpperCase()}${kind.slice(1, -1)}`,
    group: kind,
    counterEnd: CACHE_KINDS[kind].end,
    counterEndFor: `nothing: a ${kind.slice(0, -1)} id is 16 bits`,
    seedEnd: CACHE_KINDS[kind].end,
    seededBy: `Write one with next_id ${CACHE_KINDS[kind].native} and no ids: the 435's are named by number.`,
});

export const kindRegistryPath = (dataDir: string, kind: CacheKind): string => join(dataDir, 'config', 'registry', `${kind}.json`);

export const kindRegistryOptionsFromEnv = (): RegistryOptions => ({
    readonly: process.env.RUNEJS_REGISTRY_READONLY === '1' || Boolean(process.env.CI),
});

/** A cache kind's registry; `load` reads its file, a new one starts empty above the 435's. */
export class KindRegistry extends KeyRegistry<CacheKind> {
    public constructor(
        public readonly cacheKind: CacheKind,
        data?: RegistryData<CacheKind>,
        options: RegistryOptions = {},
    ) {
        super(
            rules(cacheKind),
            data ?? {
                next_id: CACHE_KINDS[cacheKind].native,
                versions: { [cacheKind]: 0 } as Record<CacheKind, number>,
                hash: {},
                ids: {},
            },
            options,
        );
    }

    public static load(path: string, kind: CacheKind, options: RegistryOptions = {}): KindRegistry {
        return new KindRegistry(kind, readRegistryData(path, rules(kind)), options);
    }

    /** The id a key names: a 435 one's number (`rs:model/1234`), or a registered key's id. */
    public resolve(key: string): number | undefined {
        const { prefix } = CACHE_KINDS[this.cacheKind];
        return key.startsWith(prefix) ? Number(key.slice(prefix.length)) : this.idOf(key);
    }

    /** The key's id, keeping its source's number where free (KeyRegistry.assignKeeping) past the 435's. */
    public assignKeeping(key: string, proposed: number | undefined): number {
        return super.assignKeeping(key, proposed, CACHE_KINDS[this.cacheKind].native);
    }

    /** Every key its id, the ones keeping their source number first (KeyRegistry.assignAllKeeping). */
    public assignAllKeepingKind(entries: { key: string; proposed: number | undefined }[]): void {
        super.assignAllKeeping(entries, CACHE_KINDS[this.cacheKind].native);
    }
}
