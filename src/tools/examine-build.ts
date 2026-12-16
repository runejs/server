import 'source-map-support/register';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { get } from 'https';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';

/**
 * `npm run examine:build -- --2004scape <Server/data/src> --wiki <snapshot.json> [--cache cache] [--out data/config]`
 *
 * Writes the examine text of every NPC and object in the 435 cache that a source vouches for, to
 * examine-npc-data.yaml and examine-object-data.yaml (the shape of examine-item-data.yaml: id and examine).
 *
 * For each cache id with a name, in order:
 * 1. 2004scape's `desc=` for the config packed at that id, when its `name=` is the cache's name (2004scape is an
 *    older revision: an id whose name moved on is not trusted);
 * 2. the OSRS wiki's examine for an infobox listing that id, when the page's name is the cache's name;
 * 3. the OSRS wiki's examine by the cache's name alone, when every page of that name gives the same one (OSRS
 *    renumbered many NPCs after 2006, so an id alone is not trusted).
 * Anything else stays empty: no text is made up. The wiki rows come from its Bucket API and are kept in the
 * snapshot file, which is fetched when it does not exist, so a rerun gives the same files.
 */

interface Examine {
    id: number;
    name: string;
    examine: string;
    source: string;
}

interface WikiRow {
    page: string;
    ids: number[];
    examine: string | null;
}

interface WikiSnapshot {
    npc: WikiRow[];
    scenery: WikiRow[];
}

const args = (): Record<string, string> => {
    const out: Record<string, string> = {};
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i += 2) {
        out[argv[i].replace(/^--/, '')] = argv[i + 1];
    }
    return out;
};

/** A name as two sources may both write it: no markup, case, trailing full stop or doubled spaces. */
export const sameName = (a: string, b: string): boolean => {
    const plain = (text: string) =>
        text
            .replace(/<[^>]+>/g, '')
            .toLowerCase()
            .replace(/\.$/, '')
            .replace(/\s+/g, ' ')
            .trim();
    return plain(a) === plain(b);
};

/** A wiki page's name without its qualifier: "Cook (Lumbridge)" is a Cook. */
const pageName = (page: string): string => page.replace(/\s*\([^)]*\)\s*$/, '');

/**
 * Wiki examine text as a player reads it, or null for none: links and emphasis unwrapped, simple entities decoded;
 * templates, and lists of an examine for each version or quest stage (bulleted), refused, as no one line of them is
 * the one a player saw.
 */
export const plainWikiText = (text: string | null): string | null => {
    if (!text || /\{\{|N\/A|^\?+$/i.test(text)) {
        return null;
    }
    const plain = text
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
        .replace(/'{2,}/g, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&(#39|apos);/g, "'")
        .replace(/&nbsp;/g, ' ')
        .trim();
    return plain.length > 0 && !/&[#a-z0-9]+;/i.test(plain) ? plain : null;
};

/** 2004scape's configs of one kind, by name: each with its `name=` and `desc=`. */
const configsOf = (scripts: string, extension: string): Map<string, { name?: string; desc?: string }> => {
    const configs = new Map<string, { name?: string; desc?: string }>();
    const walk = (dir: string): void => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const path = join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(path);
                continue;
            }
            if (!entry.name.endsWith(extension)) {
                continue;
            }
            let current: { name?: string; desc?: string } | null = null;
            for (const line of readFileSync(path, 'utf8').split('\n')) {
                const header = line.match(/^\[(.+)\]\s*$/);
                if (header) {
                    current = configs.get(header[1]) ?? {};
                    configs.set(header[1], current);
                    continue;
                }
                const at = line.indexOf('=');
                if (!current || at < 0) {
                    continue;
                }
                const key = line.slice(0, at);
                if (key === 'name' || key === 'desc') {
                    current[key] ??= line.slice(at + 1).trim();
                }
            }
        }
    };
    walk(scripts);
    return configs;
};

/** 2004scape's packed ids of one kind: id to config name. */
const packOf = (src: string, kind: string): Map<number, string> =>
    new Map(
        readFileSync(join(src, 'pack', `${kind}.pack`), 'utf8')
            .split('\n')
            .filter(Boolean)
            .map(line => {
                const [id, name] = line.split('=');
                return [Number(id), name] as [number, string];
            }),
    );

/** The examine for one cache id, from the first source that vouches for it, or null. */
export const chooseExamine = (
    id: number,
    name: string,
    older: { name?: string; desc?: string } | undefined,
    wikiById: WikiRow[],
    wikiByName: WikiRow[],
): Examine | null => {
    if (older?.desc && older.name && sameName(older.name, name)) {
        return { id, name, examine: older.desc, source: '2004scape' };
    }
    const agreed = (rows: WikiRow[]): string | null => {
        const texts = new Set(rows.map(row => plainWikiText(row.examine)).filter((text): text is string => !!text));
        return texts.size === 1 ? [...texts][0] : null;
    };
    const byId = agreed(wikiById.filter(row => sameName(pageName(row.page), name)));
    if (byId) {
        return { id, name, examine: byId, source: 'wiki' };
    }
    const byName = agreed(wikiByName);
    return byName ? { id, name, examine: byName, source: 'wiki, by name' } : null;
};

const fetchJson = (url: string): Promise<{ error?: string; bucket: Record<string, unknown>[] }> =>
    new Promise((resolve, reject) => {
        get(url, { headers: { 'User-Agent': 'RuneJS-examine-generator/1.0' } }, response => {
            let body = '';
            response.on('data', chunk => (body += chunk));
            response.on('end', () => resolve(JSON.parse(body)));
        }).on('error', reject);
    });

const fetchBucket = async (bucket: string, idField: string): Promise<WikiRow[]> => {
    const rows: WikiRow[] = [];
    for (let offset = 0; ; offset += 5000) {
        const query = `bucket('${bucket}').select('page_name','${idField}','examine').limit(5000).offset(${offset}).run()`;
        const result = await fetchJson(
            `https://oldschool.runescape.wiki/api.php?action=bucket&format=json&query=${encodeURIComponent(query)}`,
        );
        if (result.error) {
            throw new Error(`${bucket}: ${result.error}`);
        }
        for (const row of result.bucket) {
            rows.push({
                page: String(row.page_name),
                ids: ([] as unknown[]).concat(row[idField] ?? []).map(Number),
                examine: typeof row.examine === 'string' ? row.examine : null,
            });
        }
        if (result.bucket.length < 5000) {
            return rows;
        }
    }
};

const wikiSnapshot = async (file: string): Promise<WikiSnapshot> => {
    if (existsSync(file)) {
        return JSON.parse(readFileSync(file, 'utf8')) as WikiSnapshot;
    }
    const snapshot: WikiSnapshot = {
        npc: [...(await fetchBucket('infobox_npc', 'npc_id')), ...(await fetchBucket('infobox_monster', 'id'))],
        scenery: await fetchBucket('infobox_scenery', 'object_id'),
    };
    writeFileSync(file, JSON.stringify(snapshot));
    return snapshot;
};

const yamlOf = (examines: Examine[]): string =>
    examines
        .map(entry => {
            const note = entry.source === '2004scape' ? entry.name : `${entry.name}, ${entry.source}`;
            return `- id: ${entry.id} # ${note.replace(/\n/g, ' ')}\n  examine: ${JSON.stringify(entry.examine)}\n`;
        })
        .join('');

const build = async (): Promise<void> => {
    const { '2004scape': src, wiki, cache = 'cache', out = 'data/config' } = args();
    if (!src || !wiki) {
        throw new Error('usage: examine:build -- --2004scape <Server/data/src> --wiki <snapshot.json> [--cache cache] [--out data/config]');
    }
    const filestore = new Filestore(cache, { xteas: {} });
    const snapshot = await wikiSnapshot(wiki);
    const kinds = [
        {
            kind: 'npc',
            file: 'examine-npc-data.yaml',
            extension: '.npc',
            rows: snapshot.npc,
            max: 10000,
            nameOf: (id: number) => filestore.configStore.npcStore.getNpc(id)?.name,
        },
        {
            kind: 'loc',
            file: 'examine-object-data.yaml',
            extension: '.loc',
            rows: snapshot.scenery,
            max: 30000,
            nameOf: (id: number) => filestore.configStore.objectStore.getObject(id)?.name,
        },
    ];
    for (const { kind, file, extension, rows, max, nameOf } of kinds) {
        const configs = configsOf(join(src, 'scripts'), extension);
        const packed = packOf(src, kind);
        const byId = new Map<number, WikiRow[]>();
        const byName = new Map<string, WikiRow[]>();
        for (const row of rows) {
            for (const id of row.ids) {
                byId.set(id, [...(byId.get(id) ?? []), row]);
            }
            const name = pageName(row.page).toLowerCase();
            byName.set(name, [...(byName.get(name) ?? []), row]);
        }
        const examines: Examine[] = [];
        const counts = { '2004scape': 0, wiki: 0, 'wiki, by name': 0, missing: 0 };
        for (let id = 0; id < max; id++) {
            const name = nameOf(id);
            if (!name || name === 'null') {
                continue;
            }
            const older = packed.has(id) ? configs.get(packed.get(id)!) : undefined;
            const chosen = chooseExamine(id, name, older, byId.get(id) ?? [], byName.get(name.toLowerCase()) ?? []);
            if (chosen) {
                examines.push(chosen);
                counts[chosen.source as keyof typeof counts]++;
            } else {
                counts.missing++;
            }
        }
        writeFileSync(join(out, file), yamlOf(examines));
        console.log(`${file}: ${JSON.stringify(counts)}`);
    }
};

// Run as the tool, not when a test imports the rules above
if (require.main === module) {
    build().catch(error => {
        console.error(error?.stack ?? error);
        process.exit(1);
    });
}
