import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import { type Definition, read2004scapeNpcs, readPack, walk } from './npc-combat-import';

/**
 * `npm run npcs:combat-osrs -- --wiki <snapshot.json> [--fetch] --2004scape <Server/data/src> --sounds <2327-sound.txt>
 * [--write] [--hand]`: gives the NPCs that offer Attack but have no combat, and that 2004scape does not have (they
 * came after it), their combat from the OSRS wiki's monster infoboxes (the `infobox_monster` bucket).
 *
 * - OSRS renumbered the NPCs, so its ids are not ours: a config is matched by name and combat level together, and
 *   only where every infobox of that name and level agrees on the fight (levels, style, speed, bonuses). Anything
 *   else is reported and left.
 * - Melee only: an NPC whose infobox gives a ranged or magic style is reported, since its projectile or spell is not
 *   in the infobox.
 * - The wiki has no animations or sounds. Most later NPCs reuse an older model and its sequences, so where 2004scape
 *   has NPCs that stand and walk with this one's sequences, and more than half of them fight with the same attack,
 *   block and death animations and sounds, those are taken; a human (808 stance) with no such kin takes 2004scape's
 *   defaults for a human (the unarmed punch, its block, the human death). Any other NPC without them is reported and
 *   not written: one that fights without moving would be worse than one that cannot be fought yet.
 * - Aggressive NPCs hunt within one tile, 2004scape's most common hunt range: the wiki does not give one.
 * - No drops: the infobox has none; drop tables are their own follow-up.
 *
 * `--fetch` downloads the bucket into the snapshot first (it is not committed); without it the snapshot is read.
 * Written as four-space JSON; run `npx biome format --write` on the changed files after.
 */

export interface MonsterRow {
    name: string;
    combat_level?: number;
    hitpoints?: number;
    attack_level?: number;
    strength_level?: number;
    defence_level?: number;
    ranged_level?: number;
    magic_level?: number;
    attack_bonus?: number;
    strength_bonus?: number;
    stab_defence_bonus?: number;
    slash_defence_bonus?: number;
    crush_defence_bonus?: number;
    magic_defence_bonus?: number;
    range_defence_bonus?: number;
    attack_style?: string[];
    attack_speed?: number;
    is_aggressive?: string;
    respawn_time?: number;
    attribute?: string[];
    id?: string[];
}

const FIELDS = [
    'name',
    'id',
    'combat_level',
    'hitpoints',
    'attack_level',
    'strength_level',
    'defence_level',
    'ranged_level',
    'magic_level',
    'attack_bonus',
    'strength_bonus',
    'stab_defence_bonus',
    'slash_defence_bonus',
    'crush_defence_bonus',
    'magic_defence_bonus',
    'range_defence_bonus',
    'attack_style',
    'attack_speed',
    'is_aggressive',
    'respawn_time',
    'attribute',
];

/** Every monster infobox on the OSRS wiki, page by page of the bucket. */
export const fetchMonsters = async (): Promise<MonsterRow[]> => {
    const rows: MonsterRow[] = [];
    for (let offset = 0; ; offset += 5000) {
        const query = `bucket('infobox_monster').select(${FIELDS.map(field => `'${field}'`).join(',')}).limit(5000).offset(${offset}).run()`;
        const response = await fetch(
            `https://oldschool.runescape.wiki/api.php?action=bucket&format=json&query=${encodeURIComponent(query)}`,
            {
                headers: { 'User-Agent': 'RuneJS-research/1.0' },
            },
        );
        const result = (await response.json()) as { error?: string; bucket: MonsterRow[] };
        if (result.error) {
            throw new Error(`infobox_monster: ${result.error}`);
        }
        rows.push(...result.bucket);
        if (result.bucket.length < 5000) {
            return rows;
        }
    }
};

/** The parts of a row a fight depends on, to tell agreeing rows from disagreeing ones. */
const fightOf = (row: MonsterRow): string =>
    JSON.stringify([
        row.hitpoints,
        row.attack_level,
        row.strength_level,
        row.defence_level,
        row.ranged_level,
        row.magic_level,
        row.attack_bonus,
        row.strength_bonus,
        row.stab_defence_bonus,
        row.slash_defence_bonus,
        row.crush_defence_bonus,
        row.magic_defence_bonus,
        row.range_defence_bonus,
        (row.attack_style ?? []).map(style => style.toLowerCase()),
        row.attack_speed,
        row.is_aggressive,
    ]);

const MELEE: Record<string, 'stab' | 'slash' | 'crush'> = { stab: 'stab', slash: 'slash', crush: 'crush' };

// The human stance (808 `human_ready`), and 2004scape's defaults for a human that names no fighting looks
const HUMAN_STAND = 808;
const humanDefaults = (seqs: Map<string, number>, sounds: Map<string, number>) => ({
    animations: { attack: seqs.get('human_unarmedpunch')!, defend: seqs.get('human_unarmed_def')!, death: seqs.get('human_death')! },
    sounds: { attack: sounds.get('unarmed_punch')!, defend: sounds.get('human_hit4')!, death: sounds.get('human_death')! },
});

export interface OsrsImportReport {
    written: string[];
    handWritten: string[];
    unmatched: string[];
    ambiguous: string[];
    notMelee: string[];
    noAnimations: string[];
    // A name and level that matched several of our NPCs with different models: area variants, given one fight
    variantModels: string[];
}

export interface OsrsImportPaths {
    source: string;
    soundNames: string;
    npcsDir: string;
    npcRegistry: string;
}

/**
 * The fighting animations and sounds of the 2004scape NPCs that stand and walk as this one does, when they all agree.
 */
const borrowedLooks = (
    definitions: Definition[],
    seqs: Map<string, number>,
    sounds: Map<string, number>,
    stand: number | undefined,
    walk: number | undefined,
): { animations: Record<string, number>; sounds: Record<string, number> } | null => {
    if (stand === undefined) {
        return null;
    }
    const kin = definitions.filter(definition => {
        const ready = seqs.get(definition.props.readyanim ?? '');
        const walking = seqs.get((definition.props.walkanim ?? '').split(',')[0]);
        return ready === stand && (walk === undefined || walking === walk) && definition.params.attack_anim;
    });
    if (kin.length === 0) {
        return null;
    }
    const look = (definition: Definition) =>
        JSON.stringify([
            definition.params.attack_anim,
            definition.params.defend_anim,
            definition.params.death_anim,
            definition.params.attack_sound,
            definition.params.defend_sound,
            definition.params.death_sound,
        ]);
    // The look most of them fight with, when more than half do
    const counts = new Map<string, Definition[]>();
    for (const definition of kin) {
        counts.set(look(definition), [...(counts.get(look(definition)) ?? []), definition]);
    }
    const [most] = [...counts.values()].sort((a, b) => b.length - a.length);
    if (most.length * 2 <= kin.length) {
        return null;
    }
    const { params } = most[0];
    const prune = (object: Record<string, number | undefined>) =>
        Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as Record<string, number>;
    return {
        animations: prune({
            attack: seqs.get(params.attack_anim ?? ''),
            defend: seqs.get(params.defend_anim ?? ''),
            death: seqs.get(params.death_anim ?? ''),
        }),
        sounds: prune({
            attack: sounds.get(params.attack_sound ?? ''),
            defend: sounds.get(params.defend_sound ?? ''),
            death: sounds.get(params.death_sound ?? ''),
        }),
    };
};

export const importOsrsCombat = (
    paths: OsrsImportPaths,
    monsters: MonsterRow[],
    options: { write: boolean; hand: boolean },
): OsrsImportReport => {
    const definitions = read2004scapeNpcs(paths.source);
    const all2004 = [...definitions.values()];
    const seqs = readPack(join(paths.source, 'pack', 'seq.pack'));
    const sounds = new Map(
        readFileSync(paths.soundNames, 'utf8')
            .split('\n')
            .filter(line => line.includes('\t'))
            .map(line => {
                const [id, name] = line.split('\t');
                return [name.trim(), Number(id)];
            }),
    );
    const npcIds: Record<string, number> = JSON.parse(readFileSync(paths.npcRegistry, 'utf8')).ids;
    const byName = new Map<string, MonsterRow[]>();
    for (const row of monsters) {
        // Rows kept only for the wiki's history pages have no fight
        if (!row.name || (row.id ?? []).every(id => id.startsWith('hist'))) {
            continue;
        }
        const name = row.name.toLowerCase();
        byName.set(name, [...(byName.get(name) ?? []), row]);
    }
    const report: OsrsImportReport = {
        written: [],
        handWritten: [],
        unmatched: [],
        ambiguous: [],
        notMelee: [],
        noAnimations: [],
        variantModels: [],
    };
    // The NPCs each name and level gave its fight to, with their models
    const matched = new Map<string, { key: string; models: string }[]>();

    const combatFor = (key: string, entry: Record<string, unknown>, file: string): Record<string, unknown> | null => {
        const cache = entry.cache as
            | { name?: string; combat_level?: number; options?: (string | null)[]; animations?: { stand?: number; walk?: number } }
            | undefined;
        if (entry.combat || entry.extends || !cache?.options?.includes('Attack')) {
            return null;
        }
        const id = npcIds[key];
        // 2004scape's own NPCs are the 2004scape import's
        if (id === undefined || definitions.has(id)) {
            return null;
        }
        const rows = (byName.get((cache.name ?? '').toLowerCase()) ?? []).filter(row => row.combat_level === cache.combat_level);
        if (rows.length === 0) {
            report.unmatched.push(`${key} (${cache.name} ${cache.combat_level})`);
            return null;
        }
        if (new Set(rows.map(fightOf)).size !== 1 || !rows[0].hitpoints) {
            report.ambiguous.push(`${key} (${cache.name} ${cache.combat_level})`);
            return null;
        }
        const row = rows[0];
        const styles = (row.attack_style ?? []).map(style => style.toLowerCase());
        const melee = styles.filter(style => MELEE[style]);
        if (melee.length === 0 || melee.length !== styles.length) {
            report.notMelee.push(`${key} (${cache.name} ${cache.combat_level}: ${styles.join('/') || 'no style'})`);
            return null;
        }
        if (!relative(paths.npcsDir, file).startsWith('imported') && !options.hand) {
            report.handWritten.push(`${key} (${relative(paths.npcsDir, file)})`);
            return null;
        }

        // A human with no clear kin fights as 2004scape fights a human that names nothing: its defaults
        const looks =
            borrowedLooks(all2004, seqs, sounds, cache.animations?.stand, cache.animations?.walk) ??
            (cache.animations?.stand === HUMAN_STAND ? humanDefaults(seqs, sounds) : null);
        if (!looks) {
            // Not written: an NPC that fights without moving would be worse than one that cannot be fought yet
            report.noAnimations.push(key);
            return null;
        }
        const prune = <T extends Record<string, unknown>>(object: T): T =>
            Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as T;
        const attributes = (row.attribute ?? []).map(attribute => attribute.toLowerCase());
        const aggressive = (row.is_aggressive ?? '').toLowerCase().startsWith('yes');
        report.written.push(key);
        const match = `${cache.name} ${cache.combat_level}`;
        matched.set(match, [...(matched.get(match) ?? []), { key, models: JSON.stringify((cache as { models?: number[] }).models ?? []) }]);
        return prune({
            killable: true,
            respawn_time: row.respawn_time,
            skills: prune({
                hitpoints: row.hitpoints,
                attack: row.attack_level,
                strength: row.strength_level,
                defence: row.defence_level,
                ranged: row.ranged_level,
                magic: row.magic_level,
            }),
            offensive_stats: prune({ speed: row.attack_speed, attack: row.attack_bonus, strength: row.strength_bonus }),
            defensive_stats: prune({
                stab: row.stab_defence_bonus,
                slash: row.slash_defence_bonus,
                crush: row.crush_defence_bonus,
                magic: row.magic_defence_bonus,
                ranged: row.range_defence_bonus,
            }),
            animations: Object.keys(looks.animations).length ? looks.animations : undefined,
            combat: prune({
                type: 'melee',
                attack_type: MELEE[melee[0]],
                aggressive: aggressive ? true : undefined,
                aggression_radius: aggressive ? 1 : undefined,
                demon: attributes.includes('demon') ? true : undefined,
                undead: attributes.includes('undead') ? true : undefined,
                sounds: Object.keys(looks.sounds).length ? looks.sounds : undefined,
            }),
        });
    };

    for (const file of walk(paths.npcsDir, '.json')) {
        const entries = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, unknown>>;
        let changed = false;
        for (const [key, entry] of Object.entries(entries)) {
            if (key === 'presets') {
                continue;
            }
            const additions = combatFor(key, entry, file);
            if (additions) {
                entries[key] = { ...entry, ...additions };
                changed = true;
                continue;
            }
            const variations = entry.variations as (Record<string, unknown> & { suffix: string | number })[] | undefined;
            if (!variations || entry.combat || entry.extends) {
                continue;
            }
            entry.variations = variations.map(variation => {
                const found = combatFor(`${key}:${variation.suffix}`, variation, file);
                if (!found) {
                    return variation;
                }
                changed = true;
                return { ...variation, ...found };
            });
        }
        if (changed && options.write) {
            writeFileSync(file, `${JSON.stringify(entries, null, 4)}\n`);
        }
    }
    for (const [match, npcs] of matched) {
        if (new Set(npcs.map(npc => npc.models)).size > 1) {
            report.variantModels.push(`${match}: ${npcs.map(npc => npc.key).join(', ')}`);
        }
    }
    return report;
};

if (require.main === module) {
    const arg = (name: string): string | undefined => {
        const index = process.argv.indexOf(`--${name}`);
        return index === -1 ? undefined : process.argv[index + 1];
    };
    const wiki = arg('wiki');
    const source = arg('2004scape');
    const soundNames = arg('sounds');
    if (!wiki || !source || !soundNames) {
        process.stderr.write(
            'Usage: npcs:combat-osrs -- --wiki <snapshot.json> [--fetch] --2004scape <Server/data/src> --sounds <2327-sound.txt> [--write] [--hand]\n',
        );
        process.exit(1);
    }
    void (async () => {
        if (process.argv.includes('--fetch') || !existsSync(wiki)) {
            writeFileSync(wiki, `${JSON.stringify(await fetchMonsters())}\n`);
        }
        const monsters = JSON.parse(readFileSync(wiki, 'utf8')) as MonsterRow[];
        const report = importOsrsCombat(
            { source, soundNames, npcsDir: 'data/config/npcs', npcRegistry: 'data/config/npc-registry.json' },
            monsters,
            { write: process.argv.includes('--write'), hand: process.argv.includes('--hand') },
        );
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })();
}
