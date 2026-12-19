import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { walk } from './npc-combat-import';

/**
 * `npm run npcs:slayer-levels -- --wiki <snapshot.json> [--fetch] [--write]`: the Slayer level each of our NPCs needs to
 * be fought, from the OSRS wiki's monster infoboxes (`slayer_level`), matched to our NPCs by name and combat level as
 * the combat import matches them. 2004scape has no Slayer (it came in January 2005), and the levels of the monsters in
 * our cache are the same in OSRS, which came from August 2007's game, save where `data/config/slayer.json` says
 * otherwise. Written there, under `levels`, by our keys; the file's own notes are kept.
 */

/**
 * Names our 2006 cache spells otherwise than OSRS does, ours to OSRS's (lowercase).
 */
export const OSRS_NAMES: Record<string, string> = {
    'aberrant specter': 'aberrant spectre',
};

interface SlayerRow {
    name?: string;
    combat_level?: number;
    slayer_level?: number;
}

export const fetchSlayerRows = async (): Promise<SlayerRow[]> => {
    const rows: SlayerRow[] = [];
    for (let offset = 0; ; offset += 5000) {
        const query = `bucket('infobox_monster').select('name','combat_level','slayer_level').limit(5000).offset(${offset}).run()`;
        const response = await fetch(
            `https://oldschool.runescape.wiki/api.php?action=bucket&format=json&query=${encodeURIComponent(query)}`,
            {
                headers: { 'User-Agent': 'RuneJS-research/1.0' },
            },
        );
        const result = (await response.json()) as { error?: string; bucket: SlayerRow[] };
        if (result.error) throw new Error(`infobox_monster: ${result.error}`);
        rows.push(...result.bucket);
        if (result.bucket.length < 5000) return rows;
    }
};

export interface SlayerReport {
    written: Record<string, number>;
    // A name and level whose wiki rows give different levels
    ambiguous: string[];
}

/**
 * The Slayer level of every NPC of ours a wiki row names at its combat level.
 */
export const slayerLevels = (npcsDir: string, rows: SlayerRow[]): SlayerReport => {
    const byMatch = new Map<string, Set<number>>();
    for (const row of rows) {
        if (!row.name || row.slayer_level === undefined || row.slayer_level <= 1) continue;
        const match = `${row.name.toLowerCase()}|${row.combat_level}`;
        byMatch.set(match, (byMatch.get(match) ?? new Set()).add(row.slayer_level));
    }
    const report: SlayerReport = { written: {}, ambiguous: [] };
    for (const file of walk(npcsDir, '.json')) {
        const entries = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, unknown>>;
        const consider = (key: string, cache: { name?: string; combat_level?: number } | undefined) => {
            if (!cache?.name) return;
            const name = cache.name.toLowerCase();
            const levels = byMatch.get(`${OSRS_NAMES[name] ?? name}|${cache.combat_level}`);
            if (!levels) return;
            if (levels.size > 1) {
                report.ambiguous.push(`${key} (${cache.name} ${cache.combat_level}: ${[...levels].join('/')})`);
                return;
            }
            report.written[key] = [...levels][0];
        };
        for (const [key, entry] of Object.entries(entries)) {
            if (key === 'presets' || !entry) continue;
            const cache = entry.cache as { name?: string; combat_level?: number } | undefined;
            consider(key, cache);
            for (const variation of (entry.variations as (Record<string, unknown> & { suffix: string })[] | undefined) ?? []) {
                consider(`${key}:${variation.suffix}`, { ...cache, ...(variation.cache as object | undefined) });
            }
        }
    }
    return report;
};

if (require.main === module) {
    void (async () => {
        const argument = (flag: string): string | undefined => {
            const index = process.argv.indexOf(flag);
            return index >= 0 ? process.argv[index + 1] : undefined;
        };
        const wiki = argument('--wiki');
        if (!wiki) {
            process.stderr.write('Usage: npcs:slayer-levels -- --wiki <snapshot.json> [--fetch] [--write]\n');
            process.exit(1);
        }
        if (process.argv.includes('--fetch') || !existsSync(wiki)) {
            writeFileSync(wiki, `${JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), rows: await fetchSlayerRows() })}\n`);
        }
        const snapshot = JSON.parse(readFileSync(wiki, 'utf8')) as { fetched: string; rows: SlayerRow[] };
        const report = slayerLevels(join('data', 'config', 'npcs'), snapshot.rows);
        if (process.argv.includes('--write')) {
            const path = join('data', 'config', 'slayer.json');
            const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
            const sorted = Object.fromEntries(Object.entries(report.written).sort(([a], [b]) => a.localeCompare(b)));
            writeFileSync(
                path,
                `${JSON.stringify({ ...existing, levels_source: `OSRS wiki infobox_monster slayer_level, fetched ${snapshot.fetched}, by name and combat level`, levels: sorted }, null, 4)}\n`,
            );
        }
        process.stdout.write(
            `${JSON.stringify({ written: Object.keys(report.written).length, ambiguous: report.ambiguous, levels: report.written }, null, 2)}\n`,
        );
    })();
}
