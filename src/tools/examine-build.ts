import 'source-map-support/register';
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';
import '@engine/cache/whole-files';
import { setItemExamines } from './examine-items';
import { Texts377, sameText } from './examine-register/texts-377';
import { type Wiki2006, type WikiRow, wiki2006 as pagesOf2006, wikiSnapshot } from './examine-wiki';
import { laterThan2006, wordsOf } from './examine-words';

/**
 * `npm run examine:build -- --377 <Lost City's content-377> --2004scape <Server/data/src> --wiki <snapshot.json>
 * --wiki2006 <snapshot.json> [--cache cache] [--out data/config]`, after `npm run build`
 *
 * Writes the examine text of every NPC, object and item in the 435 cache that a source vouches for, to
 * examine-npc-data.yaml, examine-object-data.yaml and examine-item-data.yaml: id and examine, and beside the id the name and
 * the source.
 *
 * For each cache id with a name, in order:
 * 1. Jagex's own text for that id in its cache of revision 377 (May 2006), when it had the same name then;
 * 2. 2004scape's `desc=` for the config packed at that id, on the same terms (Jagex's too, of 2004);
 * 3. what the RuneScape wiki's page of that name said at the end of 2006, from its history. Where Jagex had texts for things
 *    of that name in May, only one of those;
 * 4. the OSRS wiki's examine today for an infobox listing that id, when the page's name is the cache's name;
 * 5. the OSRS wiki's examine by the cache's name alone, when every page of that name gives the same one (OSRS
 *    renumbered many NPCs after 2006, so an id alone is not trusted).
 * By name alone never from a page of something that came after 31 October 2006; an id of our cache under the same name was there by
 * then, whatever day OSRS gives it (a Ghost buster 500). And only a text that names nothing later (examine-words.ts).
 * Anything else stays empty: no text is made up. An item config's own `examine` (data/config/items), which goes before the data
 * file's, is set to the same text, and taken out where there is none. The wikis' rows are kept in the snapshot files, which are fetched when they
 * do not exist, so a rerun gives the same files.
 */

type Source = '377' | '2004scape' | 'wiki 2006' | 'wiki' | 'wiki, by name';

interface Examine {
    id: number;
    name: string;
    examine: string;
    source: Source;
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
            // Bronze dagger(p), and Bronze dagger (p)
            .replace(/ (?=\()/g, '')
            .trim();
    return plain(a) === plain(b);
};

/** What the cache shortens to fit, or spells its own way, and what a wiki writes for it. */
const SPELLED_OUT: readonly [RegExp, string][] = [
    [/^(a|an) (?=(red|orange|yellow|green|blue|indigo|violet) )/, ''],
    [/\bc'bow\b/, 'crossbow'],
    [/^mith\b/, 'mithril'],
    [/^(addy|adam)\b/, 'adamant'],
    [/^br'ze\b/, 'bronze'],
    [/^drag\b/, 'dragon'],
    [/\bjav'n\b/, 'javelin'],
    [/^dragon (?=bolts|bolt tips)/, 'dragonstone '],
    [/\bdragonstn\b/, 'dragonstone'],
    [/\bp'apple\b/, 'pineapple'],
    [/\bt'port\b/, 'teleport'],
    [/^pros'yte\b/, 'proselyte'],
    [/^(m'gany\b|m'(?= ))/, 'mahogany'],
    [/\bb'kcase\b/, 'bookcase'],
    [/ 'drobe\b/, ' wardrobe'],
    [/ 'scope\b/, ' telescope'],
    [/\btr'sure\b/, 'treasure'],
    [/\bmage wardrobe\b/, 'magic wardrobe'],
    [/\bmw$/, 'magic wardrobe'],
    [/\bfdb$/, 'fancy dress box'],
    [/^pharoah's\b/, "pharaoh's"],
    [/^guilded\b/, 'gilded'],
];
/** A name of the cache's as a wiki writes it: a Bronze c'bow is a bronze crossbow. */
export const spelledOut = (name: string): string =>
    SPELLED_OUT.reduce((text, [short, full]) => text.replace(short, full), name.toLowerCase().replace(/\.$/, ''));

const wordsIn = (text: string): Set<string> => new Set(text.toLowerCase().match(/[a-z]{3,}/g) ?? []);
/**
 * Whether an item's id is enough to take a wiki's text for it under another name: the two names share a word, and the text uses
 * none that only the wiki's has (a Training sword is no "basic training shortsword"). Item ids, unlike NPCs' and objects', are
 * the same today: of the 5,643 the OSRS wiki and our cache share, one is another thing.
 */
export const renamed = (ours: string, theirs: string, text: string): boolean => {
    const [own, other, said] = [wordsIn(spelledOut(ours)), wordsIn(theirs), wordsIn(text)];
    return [...other].some(word => own.has(word)) && [...other].every(word => own.has(word) || !said.has(word));
};

/** A wiki page's name without its qualifier: "Cook (Lumbridge)" is a Cook. */
const pageName = (page: string): string => page.replace(/\s*\([^)]*\)\s*$/, '');

/**
 * Wiki examine text as a player reads it, or null for none: links and emphasis unwrapped, simple entities decoded;
 * templates, and lists of an examine for each version or quest stage (bulleted), refused, as no one line of them is
 * the one a player saw.
 */
export const plainWikiText = (text: string | null): string | null => {
    if (!text || /\{\{|N\/A|^\?+$|^\s*[*#]|\n/i.test(text.trim())) {
        return null;
    }
    const plain = text
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
        .replace(/'{2,}/g, '')
        // An editor's [sic]
        .replace(/<sup\b[^>]*>.*?<\/sup>/g, '')
        .replace(/\s*<br\s*\/?>\s*/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&(#39|apos);/g, "'")
        .replace(/&nbsp;/g, ' ')
        .trim()
        // Where a key goes, which Jagex put in later: none of its texts of May 2006 say it
        .replace(/ *\((?:Used|Quick access) [^)]*\)(\.?)$/, (_, stop, at, whole) => (/[.!?]$/.test(whole.slice(0, at)) ? '' : stop || '.'))
        // Some pages quote it
        .replace(/^"([^"]*)"$/, '$1')
        .trim();
    // One for each state it can be in: Unlit: ... Lit: ...
    if ([...plain.matchAll(/(?:^|[.!?)] +)\(?[A-Z][\w' -]*(?::|\))/g)].length > 1) {
        return null;
    }
    return /[a-z0-9]/i.test(plain) && !/&[#a-z0-9]+;/i.test(plain) ? plain : null;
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

const OUR_CACHE = Date.UTC(2006, 9, 31);
/** Whether a page is of something that came after our cache, by its own date; one without a date is not known to be. */
export const cameLater = ({ release }: WikiRow): boolean => release !== null && !(Date.parse(`${release} UTC`) <= OUR_CACHE);

/** What the sources have for one cache id. */
export interface Candidates {
    /** Jagex's text of May 2006 for the id, and those it had for anything of the name. */
    jagex?: string;
    jagexByName: string[];
    older?: { name?: string; desc?: string };
    /** The RuneScape wiki's of the end of 2006, as its page has it. */
    wiki2006?: string;
    wikiById: WikiRow[];
    wikiByName: WikiRow[];
}

/** What a page's thing is called: by its infobox, and by the page, with its qualifier and without. */
const namesOf = ({ page, name }: WikiRow): string[] => [...new Set([...(name ? [name] : []), page, pageName(page)])];

/** The examine for one cache id, from the first source that vouches for it, or null. `isLater`: names something after our cache;
 * `idsAreLasting`: the wiki's ids are ours whatever it calls the thing. */
export const chooseExamine = (
    id: number,
    name: string,
    { jagex, jagexByName, older, wiki2006, wikiById, wikiByName }: Candidates,
    isLater: (text: string, dated?: boolean) => boolean = () => false,
    idsAreLasting = false,
): Examine | null => {
    if (jagex) {
        return { id, name, examine: jagex, source: '377' };
    }
    if (older?.desc && older.name && sameName(older.name, name)) {
        return { id, name, examine: older.desc, source: '2004scape' };
    }
    const dated = wiki2006 ? plainWikiText(wiki2006) : null;
    // As Jagex spelled it, where it had those words for another of the name
    const spelled = dated && (jagexByName.length ? jagexByName.find(text => sameText(text, dated)) : dated);
    if (spelled) {
        return { id, name, examine: spelled, source: 'wiki 2006' };
    }
    const agreed = (rows: WikiRow[]): string | null => {
        const texts = new Set(rows.map(row => plainWikiText(row.examine)).filter((text): text is string => !!text));
        const dated = rows.every(row => row.release !== null && !cameLater(row));
        return texts.size === 1 && !isLater([...texts][0], dated) ? [...texts][0] : null;
    };
    const called = (row: WikiRow) => namesOf(row).some(theirs => sameName(theirs, name) || sameName(theirs, spelledOut(name)));
    const byId =
        agreed(wikiById.filter(called)) ??
        (idsAreLasting ? agreed(wikiById.filter(row => !cameLater(row) && renamed(name, row.name ?? row.page, row.examine ?? ''))) : null);
    if (byId) {
        return { id, name, examine: byId, source: 'wiki' };
    }
    const byName = agreed(wikiByName.filter(row => !cameLater(row)));
    return byName ? { id, name, examine: byName, source: 'wiki, by name' } : null;
};

const yamlOf = (examines: Examine[]): string =>
    examines
        .map(
            ({ id, name, examine, source }) =>
                `- id: ${id} # ${name.replace(/\n/g, ' ')}, ${source}\n  examine: ${JSON.stringify(examine)}\n`,
        )
        .join('');

const NEEDED = ['377', '2004scape', 'wiki', 'wiki2006'];

const build = async (): Promise<void> => {
    const given = args();
    if (NEEDED.some(name => !given[name])) {
        throw new Error(
            'usage: examine:build -- --377 <content-377> --2004scape <Server/data/src> --wiki <snapshot.json> --wiki2006 <snapshot.json> [--cache cache] [--out data/config]',
        );
    }
    const { '377': source, '2004scape': src, wiki, cache = 'cache', out = 'data/config' } = given;
    const { npcStore, objectStore, itemStore } = new Filestore(cache, { xteas: {} }).configStore;
    const snapshot = await wikiSnapshot(wiki);
    const texts377 = new Texts377(source);
    const kinds = [
        { kind: 'npc', type: 'npc', file: 'examine-npc-data.yaml', rows: snapshot.npc, configs: npcStore.decodeNpcStore() },
        { kind: 'object', type: 'loc', file: 'examine-object-data.yaml', rows: snapshot.scenery, configs: objectStore.decodeObjectStore() },
        { kind: 'item', type: 'obj', file: 'examine-item-data.yaml', rows: snapshot.item, configs: itemStore.decodeItemStore() },
    ] as const;
    const named = kinds.map(
        ({ configs }) =>
            (configs as { gameId: number; name: string | null }[]).filter(config => config?.name && config.name !== 'null') as {
                gameId: number;
                name: string;
            }[],
    );

    // Everything the game itself has a word for by then: its things' names, and Jagex's texts of May
    const texts2006 = [...named.flat().map(({ name }) => name), ...kinds.flatMap(({ kind }) => texts377.all(kind))];
    const known = wordsOf(texts2006);
    // And everything the wiki says came after, by names those texts do not use already (a magic shield)
    const later = [...snapshot.npc, ...snapshot.scenery, ...snapshot.item].filter(cameLater).map(({ page }) => pageName(page));
    const isLater = laterThan2006(known, later, texts2006);

    for (const [at, { kind, type, file, rows }] of kinds.entries()) {
        const configs = configsOf(join(src, 'scripts'), `.${type}`);
        const packed = packOf(src, type);
        const byId = new Map<number, WikiRow[]>();
        const byName = new Map<string, WikiRow[]>();
        for (const row of rows) {
            for (const id of row.ids) {
                byId.set(id, [...(byId.get(id) ?? []), row]);
            }
            for (const name of new Set(namesOf(row).map(called => called.toLowerCase()))) {
                byName.set(name, [...(byName.get(name) ?? []), row]);
            }
        }
        const candidates = named[at]
            .filter(({ name }) => name !== '')
            .map(({ gameId: id, name }) => ({
                id,
                name,
                jagex: texts377.of(kind, id, name),
                jagexByName: texts377.byName(kind, name),
                older: packed.has(id) ? configs.get(packed.get(id)!) : undefined,
                wikiById: byId.get(id) ?? [],
                wikiByName: byName.get(name.toLowerCase()) ?? [],
            }));
        const unsettled = candidates.filter(({ id, name, ...rest }) => !chooseExamine(id, name, { ...rest, wikiById: [], wikiByName: [] }));
        const dated: Wiki2006 = await pagesOf2006(
            given.wiki2006,
            unsettled.map(({ name }) => name),
        );
        const examines: Examine[] = [];
        const counts: Record<string, number> = { missing: 0 };
        for (const { id, name, ...rest } of candidates.sort((a, b) => a.id - b.id)) {
            const chosen = chooseExamine(id, name, { ...rest, wiki2006: dated[name]?.examine }, isLater, kind === 'item');
            if (chosen) {
                examines.push(chosen);
            }
            const source = chosen?.source ?? 'missing';
            counts[source] = (counts[source] ?? 0) + 1;
        }
        writeFileSync(join(out, file), yamlOf(examines));
        console.log(`${file}: ${JSON.stringify(counts)}`);
        if (kind === 'item') {
            const { ids } = JSON.parse(readFileSync(join(out, 'item-registry.json'), 'utf8')) as { ids: Record<string, number> };
            const texts = new Map(examines.map(({ id, examine }) => [id, examine]));
            console.log(`items/: ${JSON.stringify(setItemExamines(join(out, 'items'), key => ids[key], texts))}`);
        }
    }
};

// Run as the tool, not when a test imports the rules above
if (require.main === module) {
    build().catch(error => {
        console.error(error?.stack ?? error);
        process.exit(1);
    });
}
