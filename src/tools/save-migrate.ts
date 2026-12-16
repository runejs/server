import 'source-map-support/register';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { type ItemIdentity, type UnmappedItem, readSaveItems, writeSaveItems } from '@engine/world/actor/player/saved-items';
import { type ItemData, sameData } from '@engine/world/items/item';
import { outputStream } from './item-config/output';

/**
 * `npm run -s saves:migrate -- <saves dir> [--out <dir>] [--data <dir>] [--canon <dir>]`
 *
 * Reads every player save with the server's loader and writes it back with each item's key beside its id, as the
 * server does at a player's next save. Without --out it only checks; with --out it writes the migrated saves there
 * (never over the input). It fails when any slot would change (id, amount or data) or any item cannot be placed, and says
 * which. Run it on copies of the live saves before a deploy that changes how items are saved.
 *
 * Items the files do not define are known by their ledgers in the canon (--canon, default <data>/quests/dynamic, a
 * pulled copy of the host's): quest items by ids.json, items added live by item-additions.json, whose aliases name
 * the key a renamed item has now.
 */

export interface SaveReport {
    file: string;
    items: number;
    unmapped: UnmappedItem[];
    changed: string[];
}

type Slots = ({ itemId: number; amount: number; data?: ItemData } | null)[] | undefined;

const differences = (where: string, before: Slots, after: Slots): string[] =>
    (before ?? []).flatMap((item, slot) => {
        const other = after?.[slot] ?? null;
        if (item === null && other === null) {
            return [];
        }
        if (!item || !other || item.itemId !== other.itemId || item.amount !== other.amount || !sameData(item.data, other.data)) {
            return [`${where} slot ${slot}: ${JSON.stringify(item)} became ${JSON.stringify(other)}`];
        }
        return [];
    });

export const migrateSave = (save: any, identity: ItemIdentity): { migrated: any; unmapped: UnmappedItem[]; changed: string[] } => {
    const read = readSaveItems(save, identity);
    const migrated = writeSaveItems({ ...save, ...read, unmapped: undefined }, identity);
    delete migrated.unmapped;
    const changed = [
        ...differences('inventory', save.inventory, migrated.inventory),
        ...differences('bank', save.bank, migrated.bank),
        ...differences('equipment', save.equipment, migrated.equipment),
        ...Object.keys(save.savedMetadata?.heldItems ?? {}).flatMap(keeper =>
            differences(`held:${keeper}`, save.savedMetadata.heldItems[keeper], migrated.savedMetadata.heldItems[keeper]),
        ),
    ];
    return { migrated, unmapped: read.unmapped, changed };
};

const readJson = <T>(path: string): T | null => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null);

/**
 * `files` (the item files' keys and ids), with the items the canon's ledgers give ids to: quest items (ids.json) and
 * items added live (item-additions.json), a renamed one's old key resolving to its id too.
 */
export const canonIdentity = (files: ItemIdentity, canonDir: string): ItemIdentity => {
    const quests = readJson<{ items?: Record<string, number> }>(join(canonDir, 'ids.json'))?.items ?? {};
    const additions = readJson<{ ids?: Record<string, number>; aliases?: Record<string, string> }>(join(canonDir, 'item-additions.json'));
    const ledger: Record<string, number> = { ...quests, ...(additions?.ids ?? {}) };
    const aliases = additions?.aliases ?? {};
    const current = (key: string): string => {
        let at = key;
        for (let seen = 0; aliases[at] !== undefined && seen <= Object.keys(aliases).length; seen++) {
            at = aliases[at];
        }
        return at;
    };
    const byId = new Map(Object.entries(ledger).map(([key, id]) => [id, key]));
    return {
        idOf: key => files.idOf(key) ?? ledger[current(key)],
        keyOf: id => files.keyOf(id) ?? byId.get(id),
    };
};

const run = async (): Promise<number> => {
    const args = process.argv.slice(2);
    const option = (name: string) => {
        const at = args.indexOf(name);
        return at === -1 ? undefined : args.splice(at, 2)[1];
    };
    const out = option('--out');
    const dataDir = option('--data') ?? 'data';
    const canonDir = option('--canon') ?? join(dataDir, 'quests', 'dynamic');
    const input = args[0];
    if (!input) {
        throw new Error('Name the saves directory: saves:migrate <dir> [--out <dir>] [--data <dir>].');
    }
    if (out && resolve(out) === resolve(input)) {
        throw new Error('--out must be another directory than the input; the input is never written.');
    }

    const registry = ItemRegistry.load(join(dataDir, 'config', 'item-registry.json'), { readonly: true });
    const { items, itemIds } = await loadItemConfigurations(join(dataDir, 'config', 'items'), registry);
    const identity = canonIdentity({ idOf: key => items[key]?.gameId, keyOf: id => itemIds[id] }, canonDir);

    const reports: SaveReport[] = [];
    for (const file of readdirSync(input).filter(name => name.endsWith('.json'))) {
        const save = JSON.parse(readFileSync(join(input, file), 'utf8'));
        const { migrated, unmapped, changed } = migrateSave(save, identity);
        const count = (list: Slots) => (list ?? []).filter(Boolean).length;
        reports.push({ file, items: count(save.inventory) + count(save.bank) + count(save.equipment), unmapped, changed });
        if (out) {
            mkdirSync(out, { recursive: true });
            writeFileSync(join(out, file), JSON.stringify(migrated, null, 4));
        }
    }
    const failed = reports.filter(report => report.unmapped.length || report.changed.length);
    const report = `${JSON.stringify({ saves: reports.length, failed: failed.length, written: Boolean(out), reports }, null, 2)}\n`;
    // The stream may be asynchronous (descriptor 3): exiting before it drains would lose the report.
    await new Promise<void>(done => outputStream().write(report, () => done()));
    return failed.length ? 1 : 0;
};

if (require.main === module) {
    run()
        .then(code => process.exit(code))
        .catch(error => {
            process.stderr.write(`${error?.message ?? error}\n`);
            process.exit(2);
        });
}
