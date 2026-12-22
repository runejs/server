import { existsSync, readFileSync, writeFileSync } from 'fs';
import { get } from 'https';
import { setTimeout as pause } from 'timers/promises';

/** An examine a wiki page has, with the ids it lists and the day the thing came. */
export interface WikiRow {
    page: string;
    /** What the infobox calls it, where it says (Dharok's helm 100, on the page of Dharok's helm); else the page's name. */
    name?: string;
    ids: number[];
    examine: string | null;
    /** As the infobox writes it: `[[11 July]] [[2005]]`; null where it says nothing. */
    release: string | null;
}

export interface WikiSnapshot {
    npc: WikiRow[];
    scenery: WikiRow[];
    item: WikiRow[];
}

/** What the RuneScape wiki's page of a name said at the end of 2006, by the name; null where it had no page or no examine. */
export type Wiki2006 = Record<string, { examine: string; revision: string } | null>;

const AGENT = 'RuneJS-examine-generator/1.0';

/** The wikis are asked one thing at a time, a second apart, and left alone for a while when they say it is too much. */
const BETWEEN_MS = 1000;
const TOO_MUCH = 429;
const LEAVE_ALONE_MS = 60_000;

const fetchJson = async <T>(url: string): Promise<T> => {
    await pause(BETWEEN_MS);
    const { status, body } = await fetchText(url);
    if (status === TOO_MUCH) {
        await pause(LEAVE_ALONE_MS);
        return fetchJson(url);
    }
    try {
        return JSON.parse(body);
    } catch (error) {
        throw new Error(`${url}: ${status}, ${(error as Error).message}`);
    }
};

const fetchText = (url: string): Promise<{ status?: number; body: string }> =>
    new Promise((resolve, reject) => {
        get(url, { headers: { 'User-Agent': AGENT } }, response => {
            const parts: Buffer[] = [];
            response.on('data', part => parts.push(part));
            response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(parts).toString('utf8') }));
        }).on('error', reject);
    });

const PAGE = 5000;
const fetchBucket = async (bucket: string, nameField: string | null, idField: string, releaseField: string): Promise<WikiRow[]> => {
    const rows: WikiRow[] = [];
    const fields = ['page_name', ...(nameField ? [nameField] : []), idField, 'examine', releaseField].map(field => `'${field}'`).join(',');
    for (let offset = 0; ; offset += PAGE) {
        const query = `bucket('${bucket}').select(${fields}).limit(${PAGE}).offset(${offset}).run()`;
        const result = await fetchJson<{ error?: string; bucket: Record<string, unknown>[] }>(
            `https://oldschool.runescape.wiki/api.php?action=bucket&format=json&query=${encodeURIComponent(query)}`,
        );
        if (result.error) {
            throw new Error(`${bucket}: ${result.error}`);
        }
        for (const row of result.bucket) {
            const release = [row[releaseField] ?? []].flat()[0];
            const name = nameField && row[nameField];
            rows.push({
                page: String(row.page_name),
                ...(typeof name === 'string' ? { name } : {}),
                ids: [row[idField] ?? []].flat().map(Number),
                examine: typeof row.examine === 'string' ? row.examine : null,
                release: typeof release === 'string' ? release : null,
            });
        }
        if (result.bucket.length < PAGE) {
            return rows;
        }
    }
};

/** The OSRS wiki's infoboxes, from the snapshot file, which is fetched when it does not exist, so that a rerun gives the same. */
export const wikiSnapshot = async (file: string): Promise<WikiSnapshot> => {
    if (existsSync(file)) {
        return JSON.parse(readFileSync(file, 'utf8')) as WikiSnapshot;
    }
    const snapshot: WikiSnapshot = {
        npc: [
            ...(await fetchBucket('infobox_npc', 'npc_name', 'npc_id', 'release')),
            ...(await fetchBucket('infobox_monster', 'name', 'id', 'release_date')),
        ],
        scenery: await fetchBucket('infobox_scenery', null, 'object_id', 'release'),
        item: await fetchBucket('infobox_item', 'item_name', 'item_id', 'release_date'),
    };
    writeFileSync(file, JSON.stringify(snapshot));
    return snapshot;
};

/** The end of the year our cache is from: the wiki was young, and most of its pages were first written that winter. */
const AS_OF = '2006-12-31T23:59:59Z';

/** The examine an infobox of those days gives, or null: one line, and not one of several versions. */
export const examineOf2006 = (page: string): string | null => {
    const lines = [...page.matchAll(/^\s*\|\s*examine\s*=\s*(.*)$/gim)].map(([, text]) => text.trim()).filter(Boolean);
    return lines.length === 1 ? lines[0] : null;
};

/** What the RuneScape wiki said of each name at the end of 2006, out of its pages' histories; asked once, and kept in the file. */
export const wiki2006 = async (file: string, names: string[]): Promise<Wiki2006> => {
    const known: Wiki2006 = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    const wanted = [...new Set(names)].filter(name => !(name in known));
    if (wanted.length) {
        console.log(`Asking the RuneScape wiki for ${wanted.length} pages of 2006, one a second.`);
    }
    for (const [at, name] of wanted.entries()) {
        known[name] = null;
        // Pages are named as sentences are, whatever the game does: Fairy ring, Dead magic tree
        const titles = [...new Set([name, name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()])];
        for (const title of titles) {
            const query = `action=query&format=json&prop=revisions&rvprop=timestamp|content&rvslots=main&rvlimit=1&rvdir=older&rvstart=${AS_OF}`;
            const { query: answer } = await fetchJson<{
                query?: { pages: Record<string, { revisions?: { timestamp: string; slots: { main: { '*': string } } }[] }> };
            }>(`https://runescape.wiki/api.php?${query}&titles=${encodeURIComponent(title)}`);
            const revision = Object.values(answer?.pages ?? {})[0]?.revisions?.[0];
            const examine = revision && examineOf2006(revision.slots.main['*'] ?? '');
            if (examine) {
                known[name] = { examine, revision: `${title}, ${revision.timestamp.slice(0, 10)}` };
                break;
            }
        }
        if (at % 50 === 49) {
            writeFileSync(file, JSON.stringify(known));
        }
    }
    writeFileSync(file, JSON.stringify(known));
    return known;
};
