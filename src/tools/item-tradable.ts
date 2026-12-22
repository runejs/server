import 'source-map-support/register';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { ItemConfiguration, ItemDetails } from '@engine/config/item-config';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { readPack, walk } from './npc-combat-import';

/**
 * `npm run items:tradable -- --377 <Lost City's content-377> --wiki <snapshot.json> [--write]`, after `npm run build`
 *
 * Compares every item's `tradable` with the sources, and with --write sets it. An item that says nothing can be traded and
 * sold, so a quest item that forgets to say so is a leak; item-tradable.test.ts lets no new one through.
 *
 * In order:
 * 1. the 435 cache: an item Jagex made a bank note of can be traded. Where the wiki of today says it cannot, neither is
 *    proof for 2006: it is left as it is, and listed;
 * 2. the OSRS wiki's infobox for the id (item ids are the same today);
 * 3. Lost City 377's `tradeable=no`, for an item still called the same. It says nothing of most, so its silence is no word;
 * 4. an item with no note that does not stack: Jagex noted whatever could be traded and did not stack, all but some twenty
 *    of the 2,900 the wiki knows.
 * What stacks and is in none of them is left as it is, and listed.
 * UNVERIFIED (IT-1): the 21 items with a bank note that the wiki calls untradeable. A trade or a sale of one on film would settle it.
 * The snapshot is the wiki's `infobox_item` bucket: page_name, item_name, item_id and tradeable (there only when true).
 */

export interface Evidence {
    /** The cache has a bank note of it. */
    noted: boolean;
    stackable: boolean;
    /** The wiki's word, where it has the id. */
    wiki?: boolean;
    /** Lost City says it cannot be traded. */
    refused377: boolean;
}

export type Because = 'note' | 'wiki' | '377' | 'no note';

export const tradableBy = ({ noted, stackable, wiki, refused377 }: Evidence): { tradable: boolean; because: Because } | null => {
    if (noted) {
        return wiki === false ? null : { tradable: true, because: 'note' };
    }
    if (wiki !== undefined) {
        return { tradable: wiki, because: 'wiki' };
    }
    if (refused377) {
        return { tradable: false, because: '377' };
    }
    return stackable ? null : { tradable: false, because: 'no note' };
};

/** An entry with its `tradable` set, beside the examine where it is new. */
export const withTradable = <T extends ItemConfiguration>(entry: T, tradable: boolean): T => {
    if ('tradable' in entry) {
        return { ...entry, tradable };
    }
    const fields = Object.entries(entry);
    const at = fields.findIndex(([name]) => name === 'examine') + 1 || (fields[0]?.[0] === 'suffix' ? 1 : 0);
    return Object.fromEntries([...fields.slice(0, at), ['tradable', tradable], ...fields.slice(at)]) as T;
};

const plain = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The names of the items Lost City 377 says cannot be traded, by id. */
const refusedIn377 = (source: string): Map<number, string> => {
    const ids = readPack(join(source, 'pack', 'obj.pack'));
    const refused = new Map<number, string>();
    for (const file of walk(join(source, 'scripts'), '.obj').filter(file => !/_unpack\/(?!377\/)/.test(file))) {
        for (const block of readFileSync(file, 'utf8').split(/^(?=\[)/m)) {
            const id = ids.get(block.match(/^\[(.+)\]/)?.[1] ?? '');
            if (id !== undefined && /^tradeable=no/m.test(block)) {
                refused.set(id, block.match(/^name=(.*)$/m)?.[1] ?? '');
            }
        }
    }
    return refused;
};

interface WikiItem {
    item_id?: string[];
    tradeable?: unknown;
}

const wikiSays = (snapshot: string): Map<number, boolean> => {
    const says = new Map<number, boolean>();
    for (const row of JSON.parse(readFileSync(snapshot, 'utf8')) as WikiItem[]) {
        for (const id of row.item_id ?? []) {
            says.set(Number(id), says.get(Number(id)) || 'tradeable' in row);
        }
    }
    return says;
};

const ITEMS = join('data', 'config', 'items');
const NOTED = ':noted';

const args = (name: string): string | undefined => {
    const at = process.argv.indexOf(name);
    return at < 0 ? undefined : process.argv[at + 1];
};

const main = async (): Promise<void> => {
    const [source, snapshot] = [args('--377'), args('--wiki')];
    if (!source || !snapshot) {
        throw new Error('usage: items:tradable -- --377 <content-377> --wiki <snapshot.json> [--write]');
    }
    const refused = refusedIn377(source);
    const wiki = wikiSays(snapshot);
    const { items } = await loadItemConfigurations(
        ITEMS,
        ItemRegistry.load(join('data', 'config', 'item-registry.json'), { readonly: true }),
    );

    const wanted = new Map<string, boolean>();
    const lists = new Map<string, string[]>();
    const list = (title: string, { gameId, name }: ItemDetails): void => {
        lists.set(title, [...(lists.get(title) ?? []), `${gameId} ${name}`]);
    };
    for (const item of Object.values(items)) {
        if (!item.name || item.key.endsWith(NOTED)) {
            continue;
        }
        const evidence = {
            noted: `${item.key}${NOTED}` in items,
            stackable: item.stackable,
            wiki: wiki.get(item.gameId),
            refused377: plain(refused.get(item.gameId) ?? '') === plain(item.name),
        };
        const verdict = tradableBy(evidence);
        if (evidence.noted && evidence.wiki === false) {
            list(
                `A bank note in the cache, untradeable on the wiki today; left ${(item.tradable as boolean | undefined) === false ? 'untradeable' : 'tradeable'}`,
                item,
            );
        }
        if (!evidence.noted && evidence.wiki && evidence.refused377) {
            list("Tradeable by the wiki, not by Lost City; the wiki's word taken", item);
        }
        if (!verdict) {
            if (!evidence.noted) {
                list('In no source; left as it is', item);
            }
            continue;
        }
        // Said outright of everything the cache has no note of; of the rest only where it was wrong
        const said = item.tradable as boolean | undefined;
        if (verdict.tradable === said || (evidence.noted && said === undefined)) {
            continue;
        }
        wanted.set(item.key, verdict.tradable);
        list(
            `${said === undefined ? 'Said nothing' : said ? 'Was tradeable' : 'Was untradeable'}, now ${verdict.tradable} (${verdict.because})`,
            item,
        );
    }
    for (const [title, entries] of [...lists].sort(([a], [b]) => (a < b ? -1 : 1))) {
        console.log(`${title}: ${entries.length}\n    ${entries.slice(0, process.argv.includes('--all') ? undefined : 25).join(', ')}`);
    }
    if (!process.argv.includes('--write')) {
        return;
    }
    let written = 0;
    for (const file of walk(ITEMS, '.json')) {
        const document: Record<string, ItemConfiguration> = JSON.parse(readFileSync(file, 'utf8'));
        let changed = false;
        for (const [key, entry] of Object.entries(document)) {
            if (key === 'presets' || typeof entry !== 'object') {
                continue;
            }
            let next = wanted.has(key) && !entry.variations?.some(({ suffix }) => !suffix) ? withTradable(entry, wanted.get(key)!) : entry;
            written += next === entry ? 0 : 1;
            const variations = next.variations?.map(variation => {
                const tradable = wanted.get(variation.suffix ? `${key}:${variation.suffix}` : key);
                written += tradable === undefined ? 0 : 1;
                return tradable === undefined ? variation : withTradable(variation, tradable);
            });
            if (variations?.some((variation, at) => variation !== next.variations![at])) {
                next = { ...next, variations };
            }
            changed ||= next !== entry;
            document[key] = next;
        }
        if (changed) {
            writeFileSync(file, `${JSON.stringify(document, null, 4)}\n`);
        }
    }
    console.log(`Set ${written} of ${wanted.size}.`);
};

if (require.main === module) {
    main().catch(error => {
        console.error(error);
        process.exit(1);
    });
}
