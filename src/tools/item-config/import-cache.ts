import { NOTED_SUFFIX, NOTE_TEMPLATE_KEY, cacheBlockFromDefinition } from '@engine/config/item-cache-config';
import type { ItemConfiguration } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { type ItemConfig, decodeItemFile } from '@engine/cache/item-codec';
import { Js5Store } from '@engine/cache/js5';
import { itemKey } from './draft';
import type { ConfigFolder } from './sources';

/**
 * The one-time move of the 435 cache's item definitions into config. Every existing entry gets the `cache`
 * block for its game id and loses the id; every id the config did not know becomes an entry under a key made
 * from its name; notes fold into their base as `noted: true`; and the registry is seeded so every key keeps the
 * id it had. After this the cache is not read for items again.
 */

export interface ImportOptions {
    cacheDir: string;
    folder: ConfigFolder;
    registryPath: string;
    /** How many ids each generated file under imported/ spans. */
    rangeSize?: number;
}

export interface ImportSummary {
    /** Entries that existed and received a cache block. */
    existing: number;
    /** Entries created under imported/. */
    imported: number;
    /** Ids that became `<key>:noted`. */
    notes: number;
    /** Imported entries that are the model of a stack size, `<key>:stack_<amount>`. */
    stackVariants: number;
    /** Imported entries with no name, `rs:unnamed_<id>`. */
    unnamed: number;
    /** Imported entries whose name another item already used, `rs:<name>:<id>`. */
    collisions: number;
    /** Files written or rewritten, relative to the items folder. */
    files: string[];
    registrySize: number;
    groupVersion: number;
}

interface Owner {
    key: string;
    file: string;
    /** The top-level key the entry lives under; for a variation, its base. */
    baseKey: string;
    /** The variation's position under its base, for a variation. */
    variation?: number;
}

const DEFAULT_RANGE = 500;
const ITEM_INDEX = 2;
const ITEM_GROUP = 10;

export const importCache = (options: ImportOptions): ImportSummary => {
    const rangeSize = options.rangeSize ?? DEFAULT_RANGE;
    const store = Js5Store.open(options.cacheDir);
    const items = [...store.groupFiles(ITEM_INDEX, ITEM_GROUP)].map(([id, file]) => decodeItemFile(id, file));
    const groupVersion = store.referenceTable(ITEM_INDEX).groups.get(ITEM_GROUP)?.version ?? 0;
    const byId = new Map<number, ItemConfig>(items.map(item => [item.gameId, item]));

    // Who already claims which id. Phase 0 made every id single-owned; this refuses to run otherwise.
    const owners = new Map<number, Owner>();
    const claim = (id: number | undefined, owner: Owner): void => {
        if (id === undefined) {
            return;
        }
        const other = owners.get(id);
        if (other) {
            throw new Error(`Game id ${id} is claimed by both ${other.key} and ${owner.key}; fix the data before importing.`);
        }
        if (!byId.has(id)) {
            throw new Error(`${owner.key} claims game id ${id}, which the cache does not have.`);
        }
        owners.set(id, owner);
    };
    const scan = options.folder.scan();
    for (const entry of scan.items) {
        const config = entry.config as ItemConfiguration & { game_id?: number };
        claim(config.game_id, { key: entry.key, file: entry.file, baseKey: entry.key });
        (config.variations ?? []).forEach((variation, index) => {
            const variationConfig = variation as typeof variation & { game_id?: number };
            const key = variation.suffix ? `${entry.key}:${variation.suffix}` : entry.key;
            claim(variationConfig.game_id, { key, file: entry.file, baseKey: entry.key, variation: index });
        });
    }
    const existingKeys = new Set([...scan.items.map(item => item.key), ...scan.presets.map(preset => preset.key)]);
    for (const owner of owners.values()) {
        existingKeys.add(owner.key);
    }

    // Notes and stack variants are derived from other items; the template is the one item every note points at.
    const noteOf = new Map<number, number>();
    const templates = new Set<number>();
    for (const item of items) {
        if (item.bankNoteTemplate !== undefined && item.bankNoteId !== undefined) {
            if (noteOf.has(item.bankNoteId)) {
                throw new Error(`Items ${noteOf.get(item.bankNoteId)} and ${item.gameId} are both notes of ${item.bankNoteId}.`);
            }
            noteOf.set(item.bankNoteId, item.gameId);
            templates.add(item.bankNoteTemplate);
        }
    }
    if (templates.size > 1) {
        throw new Error(`Notes use ${templates.size} different templates; expected one.`);
    }
    const templateId = [...templates][0];
    const noteIds = new Set(noteOf.values());

    const stackBaseOf = new Map<number, { base: number; amount: number }>();
    for (const item of items) {
        if (!item.stackableIds) {
            continue;
        }
        item.stackableIds.forEach((variantId, slot) => {
            if (variantId === undefined || variantId === 0 || stackBaseOf.has(variantId) || owners.has(variantId)) {
                return;
            }
            stackBaseOf.set(variantId, { base: item.gameId, amount: item.stackableAmounts?.[slot] ?? 0 });
        });
    }

    // Keys: existing first, then names, then the derived keys that need a base's key.
    const keys = new Map<number, string>();
    const taken = new Set(existingKeys);
    let collisions = 0;
    let unnamed = 0;
    for (const [id, owner] of owners) {
        keys.set(id, owner.key);
    }
    if (templateId !== undefined && !keys.has(templateId)) {
        keys.set(templateId, NOTE_TEMPLATE_KEY);
        taken.add(NOTE_TEMPLATE_KEY);
    }

    const plain = items.filter(item => !keys.has(item.gameId) && !noteIds.has(item.gameId) && !stackBaseOf.has(item.gameId));
    const byName = new Map<string, ItemConfig[]>();
    for (const item of plain) {
        if (item.name === null || item.name === undefined) {
            continue;
        }
        const candidate = itemKey(item.name);
        const group = byName.get(candidate) ?? [];
        group.push(item);
        byName.set(candidate, group);
    }
    for (const [candidate, group] of byName) {
        group.sort((a, b) => a.gameId - b.gameId);
        for (const item of group) {
            if (!taken.has(candidate)) {
                keys.set(item.gameId, candidate);
                taken.add(candidate);
            } else {
                const suffixed = `${candidate}:${item.gameId}`;
                keys.set(item.gameId, suffixed);
                taken.add(suffixed);
                collisions++;
            }
        }
    }
    for (const item of plain) {
        if (!keys.has(item.gameId)) {
            keys.set(item.gameId, `rs:unnamed_${item.gameId}`);
            unnamed++;
        }
    }
    for (const [variantId, { base, amount }] of stackBaseOf) {
        const baseKey = keys.get(base);
        if (!baseKey) {
            throw new Error(`Stack variant ${variantId} belongs to ${base}, which has no key.`);
        }
        let key = `${baseKey}:stack_${amount}`;
        while (taken.has(key)) {
            key = `${key}_${variantId}`;
        }
        keys.set(variantId, key);
        taken.add(key);
    }
    for (const [baseId, noteId] of noteOf) {
        const baseKey = keys.get(baseId);
        if (!baseKey) {
            throw new Error(`Note ${noteId} is of ${baseId}, which has no key.`);
        }
        keys.set(noteId, `${baseKey}${NOTED_SUFFIX}`);
    }
    for (const item of items) {
        if (!keys.has(item.gameId)) {
            throw new Error(`Item ${item.gameId} was given no key.`);
        }
    }

    const keyOf = (id: number): string => {
        const key = keys.get(id);
        if (!key) {
            throw new Error(`No key for item ${id}.`);
        }
        return key;
    };
    const blockFor = (item: ItemConfig) => cacheBlockFromDefinition(item, keyOf, noteOf.has(item.gameId));

    // Existing entries: the block goes in, the id comes out.
    const files = new Set<string>();
    const documents = new Map<string, Record<string, unknown>>();
    const document = (file: string): Record<string, unknown> => {
        let doc = documents.get(file);
        if (!doc) {
            doc = options.folder.read(file);
            documents.set(file, doc);
        }
        return doc;
    };
    let existing = 0;
    for (const [id, owner] of owners) {
        const doc = document(owner.file);
        const base = doc[owner.baseKey] as Record<string, unknown> | undefined;
        const target =
            owner.variation === undefined
                ? base
                : ((base?.variations as Record<string, unknown>[] | undefined)?.[owner.variation] as Record<string, unknown>);
        if (!target) {
            throw new Error(`Could not find ${owner.key} in ${owner.file}.`);
        }
        delete target.game_id;
        // The old top-level stackable was never read; stackability now lives in the block.
        delete target.stackable;
        target.cache = blockFor(byId.get(id) as ItemConfig);
        files.add(owner.file);
        existing++;
    }

    // Imported entries, by id range, notes excluded (they are derived from their base's block).
    let imported = 0;
    const ranges = new Map<string, Record<string, unknown>>();
    for (const item of items) {
        const id = item.gameId;
        if (owners.has(id) || noteIds.has(id)) {
            continue;
        }
        const start = Math.floor(id / rangeSize) * rangeSize;
        const file = `imported/${String(start).padStart(4, '0')}-${String(start + rangeSize - 1).padStart(4, '0')}.json`;
        const doc = ranges.get(file) ?? {};
        doc[keyOf(id)] = { cache: blockFor(item) };
        ranges.set(file, doc);
        imported++;
    }

    for (const [file, doc] of documents) {
        options.folder.writeText(file, `${JSON.stringify(doc, null, 4)}\n`);
    }
    for (const [file, doc] of ranges) {
        options.folder.writeText(file, `${JSON.stringify(doc, null, 4)}\n`);
        files.add(file);
    }

    // The cache's version, seeded: the first build is past it
    const registry = new ItemRegistry({ next_id: 0, versions: { items: groupVersion }, ids: {} });
    for (const [id, key] of keys) {
        registry.seed(key, id);
    }
    registry.save(options.registryPath);

    return {
        existing,
        imported,
        notes: noteOf.size,
        stackVariants: stackBaseOf.size,
        unnamed,
        collisions,
        files: [...files].sort(),
        registrySize: registry.size,
        groupVersion,
    };
};
