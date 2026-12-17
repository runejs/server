import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { type NpcDefinition, decodeNpcFile } from '@engine/cache/npc-codec';
import { npcBlockFromDefinition } from '@engine/config/npc-cache-config';
import { NpcRegistry } from '@engine/config/npc-registry';

/**
 * `npm run npcs:import`: the one-time move of the 435 cache's NPC definitions into config (docs/MODS.md#config), as
 * `items import-cache` was for items. Every config entry or variation with a `game_id` gets the `cache` block of that
 * id and loses the id; an id two entries claim gets a key of its own and both become `as` it; every id no config
 * names becomes an entry under data/config/npcs/imported/; the registry is seeded so every key keeps its id.
 */

export interface NpcImportSummary {
    /** Entries and variations that received a cache block. */
    existing: number;
    /** Entries that became `as` another (they shared an id). */
    shared: number;
    /** Entries written under imported/. */
    imported: number;
    files: string[];
}

const NPC_INDEX = 2;
const NPC_GROUP = 9;
const RANGE = 500;

type Entry = Record<string, unknown> & {
    game_id?: number;
    variations?: (Record<string, unknown> & { suffix: string | number; game_id?: number })[];
};

const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : path.endsWith('.json') ? [path] : [];
    });

/** `rs:` and the name in snake case, as the item import made keys. */
const keyFromName = (name: string | undefined): string | null => {
    const slug = (name ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return slug && slug !== 'null' ? `rs:${slug}` : null;
};

export const importNpcs = (cacheDir: string, npcsDir: string, registryPath: string): NpcImportSummary => {
    if (existsSync(registryPath)) {
        throw new Error(`${registryPath} exists; the NPCs have already been imported.`);
    }
    const store = Js5Store.open(cacheDir);
    const definitions = new Map<number, NpcDefinition>(
        [...store.groupFiles(NPC_INDEX, NPC_GROUP)].map(([id, file]) => [id, decodeNpcFile(id, file)]),
    );
    const groupVersion = store.referenceTable(NPC_INDEX).groups.get(NPC_GROUP)?.version ?? 0;

    // Who claims each id: a top-level entry's key, or a variation's `<key>:<suffix>`.
    const files = new Map<string, Record<string, Entry>>(walk(npcsDir).map(path => [path, JSON.parse(readFileSync(path, 'utf8'))]));
    const claims = new Map<number, string[]>();
    const claim = (id: number | undefined, key: string) => {
        if (id !== undefined) {
            claims.set(id, [...(claims.get(id) ?? []), key]);
        }
    };
    for (const configs of files.values()) {
        for (const [key, entry] of Object.entries(configs)) {
            if (key === 'presets') {
                continue;
            }
            claim(entry.game_id, key);
            for (const variation of entry.variations ?? []) {
                claim(variation.game_id, `${key}:${variation.suffix}`);
            }
        }
    }

    // Every id's owning key: the one entry that claims it, or a key made from its name.
    const owner = new Map<number, string>();
    const taken = new Set<string>();
    for (const [id, keys] of claims) {
        if (keys.length === 1) {
            owner.set(id, keys[0]);
            taken.add(keys[0]);
        }
    }
    for (const configs of files.values()) {
        for (const key of Object.keys(configs)) {
            taken.add(key);
        }
    }
    /** The keys made for ids no config named, with their ids. */
    const imported = new Map<string, number>();
    for (const [id, definition] of [...definitions].sort((a, b) => a[0] - b[0])) {
        if (owner.has(id)) {
            continue;
        }
        const named = keyFromName(definition.name);
        const key = named && !taken.has(named) ? named : named ? `${named}:${id}` : `rs:unnamed_${id}`;
        owner.set(id, key);
        taken.add(key);
        imported.set(key, id);
    }
    const keyOf = (id: number) => owner.get(id);
    const blockOf = (id: number) => {
        const definition = definitions.get(id);
        if (!definition) {
            throw new Error(`An NPC config names game id ${id}, which the cache does not have.`);
        }
        return npcBlockFromDefinition(definition, keyOf);
    };

    let existing = 0;
    let shared = 0;
    const settle = (entry: { game_id?: number; [field: string]: unknown }) => {
        if (entry.game_id === undefined) {
            return;
        }
        const id = entry.game_id;
        delete entry.game_id;
        if ((claims.get(id) ?? []).length > 1) {
            entry.as = owner.get(id);
            shared++;
        } else {
            entry.cache = blockOf(id);
            existing++;
        }
    };
    const written: string[] = [];
    for (const [path, configs] of files) {
        for (const [key, entry] of Object.entries(configs)) {
            if (key === 'presets') {
                continue;
            }
            settle(entry);
            entry.variations?.forEach(settle);
        }
        writeFileSync(path, `${JSON.stringify(configs, null, 4)}\n`);
        written.push(relative(npcsDir, path));
    }

    // The ids no config named, a file per range of ids, each with its cache block.
    const importedDir = join(npcsDir, 'imported');
    mkdirSync(importedDir, { recursive: true });
    const byRange = new Map<number, Record<string, unknown>>();
    for (const [key, id] of imported) {
        const range = Math.floor(id / RANGE) * RANGE;
        byRange.set(range, { ...(byRange.get(range) ?? {}), [key]: { cache: blockOf(id) } });
    }
    for (const [range, entries] of [...byRange].sort((a, b) => a[0] - b[0])) {
        const path = join(importedDir, `${range}-${range + RANGE - 1}.json`);
        writeFileSync(path, `${JSON.stringify(entries, null, 4)}\n`);
        written.push(relative(npcsDir, path));
    }

    const registry = new NpcRegistry({ next_id: 0, versions: { npcs: groupVersion }, hash: {}, ids: {} });
    for (const [id, key] of [...owner].sort((a, b) => a[0] - b[0])) {
        registry.seed(key, id);
    }
    registry.save(registryPath);
    return { existing, shared, imported: imported.size, files: written.sort() };
};

if (require.main === module) {
    const summary = importNpcs('cache', join('data', 'config', 'npcs'), join('data', 'config', 'npc-registry.json'));
    process.stdout.write(`${JSON.stringify({ ...summary, files: summary.files.length }, null, 2)}\n`);
}
