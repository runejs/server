import { readFileSync } from 'fs';
import { gzipSync } from 'zlib';
import { encodeLocs, decodeLocs } from '@engine/cache/locs-codec';
import { ItemRegistry } from '@engine/config/item-registry';
import { type CacheKind, KindRegistry, kindRegistryPath } from '@engine/config/kind-registries';
import { type KeyRegistry } from '@engine/config/key-registry';
import { NATIVE_ITEM_COUNT } from '@engine/config/item-registry';
import { NATIVE_NPC_COUNT, NpcRegistry } from '@engine/config/npc-registry';
import { NATIVE_OBJECT_COUNT, ObjectRegistry } from '@engine/config/object-registry';
import { IMPORT_KINDS, type ImportKind, type ImportResult } from './importer';

/** The data file's limit for the clients in use until the release that raises it (52,428,800 bytes, the clients' Signlink limit). */
export const DATA_FILE_LIMIT = 52_428_800;
const SECTOR = 520;
const SECTOR_PAYLOAD = 512;

export interface ImportReport {
    lines: string[];
    /** Each clash: what the source numbered it, and the number it gets here. */
    clashes: { kind: ImportKind; key: string; source: number; ours: number }[];
    /** About what the mod adds to the data file: its groups gzipped, in 520-byte sectors. */
    storedBytes: number;
    rawBytes: number;
}

/** What one stored group costs the data file: its container (gzip, 9-byte header, version) in whole sectors. */
const storedSize = (data: Buffer): number => Math.ceil((gzipSync(data).length + 11) / SECTOR_PAYLOAD) * SECTOR;

/**
 * The report printed before anything is written (docs/MODS.md#the-importer): counts, what stays ours, every clash and the
 * number it will get against the registries as committed (a copy of each, never saved), the opcodes dropped, and the
 * bytes. `dataDir` holds the registries.
 */
export const reportImport = (result: ImportResult, dataDir: string): ImportReport => {
    const load = <T>(path: string, make: (data: any) => T): T => make(JSON.parse(readFileSync(path, 'utf8')));
    const configRegistries: Record<'npcs' | 'objects' | 'items', [KeyRegistry<string>, number]> = {
        npcs: [load(`${dataDir}/config/npc-registry.json`, data => new NpcRegistry(data)), NATIVE_NPC_COUNT],
        objects: [load(`${dataDir}/config/object-registry.json`, data => new ObjectRegistry(data)), NATIVE_OBJECT_COUNT],
        items: [load(`${dataDir}/config/item-registry.json`, data => new ItemRegistry(data)), NATIVE_ITEM_COUNT],
    };
    const kinds = new Map<CacheKind, KindRegistry>();
    const kindRegistry = (kind: CacheKind): KindRegistry => {
        let registry = kinds.get(kind);
        if (!registry) {
            registry = KindRegistry.load(kindRegistryPath(dataDir, kind), kind);
            kinds.set(kind, registry);
        }
        return registry;
    };
    const clashes: ImportReport['clashes'] = [];
    const given = new Map<string, number>();
    for (const kind of IMPORT_KINDS) {
        const things = result.things[kind];
        if (!things.length) continue;
        // The boot numbers raw kinds in file-name order and configs in file order; the report does the same
        const ordered = kind in configRegistries ? things : [...things].sort((a, b) => a.slug.localeCompare(b.slug));
        const entries = ordered.map(({ source, slug }) => ({ key: `${result.namespace}:${slug}`, proposed: source }));
        if (kind in configRegistries) {
            const [registry, nativeEnd] = configRegistries[kind as 'npcs'];
            registry.assignAllKeeping(entries, nativeEnd);
        } else {
            kindRegistry(kind as CacheKind).assignAllKeepingKind(entries);
        }
        for (const { source, slug } of ordered) {
            const key = `${result.namespace}:${slug}`;
            const ours =
                kind in configRegistries
                    ? configRegistries[kind as 'npcs'][0].assignKeeping(key, source, configRegistries[kind as 'npcs'][1])
                    : kindRegistry(kind as CacheKind).assignKeeping(key, source);
            given.set(`${kind} ${source}`, ours);
            if (ours !== source) clashes.push({ kind, key, source, ours });
        }
    }

    // The squares as the boot will place them: an object the client's smart shorts cannot reach refuses here, not there
    for (const [square, { locs }] of result.squares) {
        try {
            encodeLocs(decodeLocs(locs).map(loc => ({ ...loc, objectId: given.get(`objects ${loc.objectId}`) ?? loc.objectId })));
        } catch (error) {
            throw new Error(`Map square ${square} cannot place its objects at their new numbers: ${(error as Error).message}`);
        }
    }

    let rawBytes = 0;
    let storedBytes = 0;
    const frameGroups = new Map<string, Buffer[]>();
    for (const [path, bytes] of result.files) {
        rawBytes += bytes.length;
        const frames = /^cache\/frames\/([^/]+)\//.exec(path);
        if (frames) {
            frameGroups.set(frames[1], [...(frameGroups.get(frames[1]) ?? []), bytes]);
        } else if (path.startsWith('cache/') && path.endsWith('.dat')) {
            storedBytes += storedSize(bytes);
        }
    }
    for (const group of frameGroups.values()) storedBytes += storedSize(Buffer.concat(group));

    const lines = [
        `Import into ${result.namespace}:`,
        ...IMPORT_KINDS.map(
            kind =>
                `  ${kind.padEnd(10)} ${String(result.things[kind].length).padStart(5)} imported, ${String(result.shared[kind].length).padStart(4)} the 435's own`,
        ),
        `  map squares ${[...result.squares.keys()].join(', ') || 'none'}`,
        `Renumbered (their source number is ours or taken): ${clashes.length || 'none'}`,
        ...clashes.map(clash => `  ${clash.kind} ${clash.key}: ${clash.source} -> ${clash.ours}`),
        `Opcodes the 435 lacks, dropped: ${Object.keys(result.dropped).length} definitions`,
        ...summariseDropped(result.dropped),
        `Bytes: ${rawBytes} raw; about ${storedBytes} in the data file (${(storedBytes / 1048576).toFixed(2)} MB of the ${(DATA_FILE_LIMIT / 1048576).toFixed(0)} MB the clients in use allow, all mods and the game together)`,
    ];
    return { lines, clashes, storedBytes, rawBytes };
};

const summariseDropped = (dropped: ImportResult['dropped']): string[] => {
    const byOpcode = new Map<string, number>();
    for (const [key, opcodes] of Object.entries(dropped)) {
        const kind = key.slice(0, key.indexOf(':'));
        for (const { opcode, meaning } of opcodes) {
            const label = `${kind} opcode ${opcode} (${meaning})`;
            byOpcode.set(label, (byOpcode.get(label) ?? 0) + 1);
        }
    }
    return [...byOpcode].sort(([a], [b]) => a.localeCompare(b)).map(([label, count]) => `  ${label}: ${count}`);
};
