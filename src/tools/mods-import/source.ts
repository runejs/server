import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { nameHash } from '@engine/cache/build-cache';

/** Config archive 2's groups, the same in the 435 and OSRS 26. */
export const CONFIG = { objects: 6, npcs: 9, items: 10, sequences: 12, spotanims: 13, varbits: 14, varps: 16 } as const;
export const ARCHIVE = { frames: 0, framemaps: 1, config: 2, maps: 5, models: 7 } as const;

/**
 * A cache read for import: the store, its map keys, and what identifies it. OpenRS2's `disk.zip` unpacked is a disk
 * cache our store opens as it is; its `keys.json` holds the squares' XTEA keys.
 */
export class SourceCache {
    public readonly store: Js5Store;
    private readonly keys: Map<string, number[]>;
    private readonly configs = new Map<number, Map<number, Buffer>>();

    public constructor(
        public readonly cacheDir: string,
        keysPath: string | null,
        /** What the cache is, as provenance records it: `openrs2:352`. */
        public readonly name: string,
    ) {
        this.store = Js5Store.open(cacheDir);
        const keys: { name: string; key: number[] }[] = keysPath ? JSON.parse(readFileSync(keysPath, 'utf8')) : [];
        this.keys = new Map(keys.map(({ name: square, key }) => [square, key]));
        this.keysSha256 = keysPath ? sha256(readFileSync(keysPath)) : null;
    }

    public readonly keysSha256: string | null;

    /** The SHA-256 of the cache's data file and reference tables, so a re-import can prove it read the same bytes. */
    public get dataSha256(): string {
        const digest = createHash('sha256').update(readFileSync(join(this.cacheDir, 'main_file_cache.dat2')));
        for (let index = 0; index < 256; index++) {
            const table = this.store.read(255, index);
            if (table) {
                digest.update(`${index}:`).update(table);
            }
        }
        return digest.digest('hex');
    }

    /** A config group's files, read once. */
    public config(group: number): Map<number, Buffer> {
        let files = this.configs.get(group);
        if (!files) {
            files = this.store.groupFiles(ARCHIVE.config, group);
            this.configs.set(group, files);
        }
        return files;
    }

    /** The group a named file is in (a map square's), or undefined. */
    public groupByName(archive: number, name: string): number | undefined {
        const hash = nameHash(name);
        for (const [id, group] of this.store.referenceTable(archive).groups) {
            if (group.nameHash === hash) {
                return id;
            }
        }
        return undefined;
    }

    /** A map square's terrain and objects, decrypted; undefined when the cache has no such square. */
    public square(square: string): { map: Buffer; locs: Buffer } | undefined {
        const mapGroup = this.groupByName(ARCHIVE.maps, `m${square}`);
        const locsGroup = this.groupByName(ARCHIVE.maps, `l${square}`);
        if (mapGroup === undefined || locsGroup === undefined) {
            return undefined;
        }
        return {
            map: this.store.groupFiles(ARCHIVE.maps, mapGroup).get(0)!,
            locs: this.store.groupFiles(ARCHIVE.maps, locsGroup, this.keys.get(`l${square}`)).get(0)!,
        };
    }

    /** A single-file group's bytes (a model, a framemap), or undefined. */
    public single(archive: number, group: number): Buffer | undefined {
        return this.store.referenceTable(archive).groups.has(group) ? this.store.groupFiles(archive, group).get(0) : undefined;
    }

    public has(archive: number, group: number): boolean {
        return this.store.referenceTable(archive).groups.has(group);
    }
}

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');
