import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import combatSpells from '../../data/config/combat-spells.json';
import { type Definition, read2004scapeNpcs, readPack, walk } from './npc-combat-import';
import { LOOKS } from './npc-looks';
import { OSRS_NAMES } from './slayer-levels';

/**
 * `npm run npcs:combat-osrs -- --wiki <snapshot.json> [--fetch] --2004scape <Server/data/src> --sounds <2327-sound.txt>
 * [--npcs377 <npc.pack> --npcs-osrs <2327-npc.txt> --sequences <2327-seq.txt>] [--ranged <osrsbox_2021_defence_ranged.tsv>] [--write] [--hand]`: gives the NPCs that offer Attack but have no combat, and that 2004scape does not have (they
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
 * - With the three name lists, an NPC that npc-looks.ts has is matched by identity instead: Jagex's name for our id (Lost
 *   City 377's npc.pack) is its name in OSRS too, whose id picks the wiki's row, and it fights with the looks named there.
 * - The wiki does not give how far an aggressive NPC looks: as many tiles as it is wide, unless npc-looks.ts says it
 *   (plans/server/review/aggression-radius.md).
 *   UNVERIFIED (CB-2): that range is ours for every NPC imported here. Recordings of each would settle it.
 * - The bucket lost its one ranged defence when the wiki split it into light, standard and heavy (2024), so a snapshot
 *   from after that has none and every NPC would defend ranged at 0. `--ranged` reads the single value 2006 had from
 *   research's table of the wiki as of September 2021 (research/captures/configs, needs-source NS-62), by OSRS id.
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
    magic_attack_bonus?: number;
    magic_damage_bonus?: number;
    range_attack_bonus?: number;
    range_strength_bonus?: number;
    stab_defence_bonus?: number;
    slash_defence_bonus?: number;
    crush_defence_bonus?: number;
    magic_defence_bonus?: number;
    range_defence_bonus?: number;
    attack_style?: string[];
    // As the wiki writes them, a style named beside each where there are several ("35 (Melee)")
    max_hit?: string[];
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
    'magic_attack_bonus',
    'magic_damage_bonus',
    'range_attack_bonus',
    'range_strength_bonus',
    'stab_defence_bonus',
    'slash_defence_bonus',
    'crush_defence_bonus',
    'magic_defence_bonus',
    'range_defence_bonus',
    'attack_style',
    'max_hit',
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

/**
 * The rows with the ranged defence they had before the wiki split it, from a table of OSRS ids (`osrs_id` and `dranged`
 * columns, tab separated, `#` lines skipped). A row whose ids the table does not have, or gives different values, is
 * left as it was.
 */
export const withRangedDefence = (rows: MonsterRow[], table: string): MonsterRow[] => {
    const [header, ...lines] = table.split('\n').filter(line => line && !line.startsWith('#'));
    const columns = header.split('\t');
    const id = columns.indexOf('osrs_id');
    const ranged = columns.indexOf('dranged');
    if (id < 0 || ranged < 0) {
        throw new Error('The ranged defence table needs the columns osrs_id and dranged');
    }
    const byId = new Map(lines.map(line => line.split('\t')).map(cells => [cells[id], Number(cells[ranged])]));
    return rows.map(row => {
        const values = new Set((row.id ?? []).flatMap(each => byId.get(each) ?? []));
        return values.size === 1 ? { ...row, range_defence_bonus: [...values][0] } : row;
    });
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
        row.magic_attack_bonus,
        row.magic_damage_bonus,
        row.range_attack_bonus,
        row.range_strength_bonus,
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

/**
 * A captured attack: its style (which of the wiki's max hits is its own), its animation, and for a shot or a spell
 * its graphics and flight, as rune-js-research's recordings show them (research/NPC-ATTACKS.md). Every id is ours
 * (the bridge says `=` against cache 352); projectile heights are OSRS units over four.
 */
interface CapturedAttack {
    style: 'melee' | 'ranged' | 'magic';
    // The wiki's max hit labelled with this style, where it labels the attack otherwise (a zygomite's spores, a magic
    // attack its "magical ranged", have their max as "(Ranged)")
    max_from?: 'melee' | 'ranged' | 'magic';
    attack_type: 'stab' | 'slash' | 'crush' | 'ranged' | 'magic';
    animation: number;
    weight?: number;
    attack_range?: number;
    spell?: string;
    projectile?: {
        launch?: number;
        travel?: number;
        profile?: {
            start_height: number;
            end_height: number;
            delay: number;
            slope: number;
            length: number;
            offset: number;
            step: number;
            launch_height?: number;
        };
    };
    impact?: number;
    impact_height?: number;
    // The sound the target hears as this attack is made, over the NPC's own attack sound (the abyssal guardian's ranged)
    sound?: number;
    // What the target hears as it lands, on a hit and on a miss
    impact_sound?: number;
    miss_sound?: number;
    // How far around the NPC everyone hears the attack, where that is recorded, in place of the target alone
    sound_radius?: number;
    // The nearest it is made from, and a magic attack that strikes as a blow does (see the combat config)
    min_range?: number;
    as_a_blow?: boolean;
}

interface CapturedNpc {
    attacks: CapturedAttack[];
    defend?: number;
    death?: number;
    // Its own sounds, recorded or named by Jagex, over any it borrows
    sounds?: { attack?: number; defend?: number; death?: number };
    // Used though the wiki gives it melee only: an NPC no other borrows its looks from (the Barrows brothers)
    always?: boolean;
    // The wiki row to take where several of its name and level differ, by its OSRS id: the one another source matches
    prefer_row?: string;
    /** Set upon a player however long they have been about. */
    ignores_tolerance?: boolean;
    /** How far it looks for a player, where a source says so. */
    aggression_radius?: number;
    /** What else sets its fighting apart, written as it stands (see the combat config). */
    traits?: {
        demon?: boolean;
        ignores_single_way?: boolean;
        unnoticed?: boolean;
        ignores_protection_prayers?: boolean;
        loses_interest_beyond?: number;
        regeneration_ticks?: number;
        hunts_any_level?: boolean;
        experience_share?: number;
    };
}

// A melee attack; `magic` for the magical melee of the slayer monsters, a blow rolled against magic defence
const melee = (attack_type: 'stab' | 'slash' | 'crush' | 'magic', animation: number, weight?: number): CapturedAttack => ({
    style: 'melee',
    attack_type,
    animation,
    attack_range: 1,
    weight,
});

/**
 * The NPCs whose ranged or magic attacks the recordings show (research/NPC-ATTACKS.md, sections 2 and 3), by name.
 * Weights where an NPC has several are not in the recordings: equal, unless noted.
 */
// Blamish snails: all three colours spit alike (the recording has all three)
const BLAMISH_SNAIL: CapturedNpc = {
    attacks: [
        {
            style: 'ranged',
            attack_type: 'ranged',
            animation: 1277,
            attack_range: 7,
            projectile: {
                travel: 109,
                profile: { start_height: 8, end_height: 31, delay: 20, slope: 10, length: 26, offset: 56, step: 10 },
            },
        },
    ],
    defend: 1278,
    death: 1279,
    sounds: { attack: 790 },
};

/**
 * A slayer monster's gaze or screech at a player without the item that protects them (LC 377 skill_slayer, #148): from
 * up to 5 tiles, flying as LC's player_projectile call has it, 32 high at the player.
 * UNVERIFIED (CB-4): the flight, which LC marks TODO each time, and the 5 tiles, which only LC has. A recording would
 * settle both.
 */
const gaze = (animation: number, travel: number, startHeight: number) =>
    ({
        style: 'magic',
        attack_type: 'magic',
        animation,
        attack_range: 5,
        projectile: {
            travel,
            profile: { start_height: startHeight, end_height: 32, delay: 0, slope: 0, length: 0, offset: 16, step: 2 },
        },
    }) as const;

/**
 * A gnome's bow shot (research's NPC-ATTACKS.md section 6), the same for every gnome that shoots; from six tiles, as
 * 2004scape's gnome.npc and LC 377's have it (plans/server/review/combat-npcs.md NF-GT-2).
 */
const GNOME_ARROW = {
    style: 'ranged',
    attack_type: 'ranged',
    animation: 190,
    attack_range: 6,
    projectile: {
        launch: 18,
        travel: 9,
        profile: { start_height: 25, end_height: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5, launch_height: 48 },
    },
} as const;
const GNOME_SOUNDS = { attack: 2693, defend: 455, death: 454 };

/** Whether a spell lowers a stat and does no damage (a curse in combat-spells.json: a drain, no max hit). */
const curseSpell = (key: string | undefined): boolean => {
    const spell = key ? combatSpells.spells.find(each => each.key === key) : undefined;
    return spell !== undefined && 'drain' in spell && !('maxHit' in spell) && !('maxHitFromLevel' in spell);
};

const CAPTURED: Record<string, CapturedNpc> = {
    // cap3276: fireballs 448 three ticks after 2656 (the 90 cycles of that wait are the delay), 2+8 per tile; launch
    // 447 on Jad; 157 on the player. The rock (2652): 451 on the player three ticks after, the hit five (34 of 34);
    // here both at five, since a shot's impact and hit land together and the hit's tick is the one a prayer must
    // meet. Melee 2655 only beside him. The 449/450 follow-up balls are not drawn.
    'tztok-jad': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2656,
                // firebreath (recorded, 36 of 36)
                sound: 159,
                attack_range: 10,
                projectile: {
                    launch: 447,
                    travel: 448,
                    profile: {
                        start_height: 128,
                        end_height: 31,
                        delay: 92,
                        slope: 16,
                        length: 0,
                        offset: 32,
                        step: 8,
                        launch_height: 512,
                    },
                },
                impact: 157,
                impact_height: 0,
            },
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2652,
                attack_range: 10,
                projectile: { profile: { start_height: 0, end_height: 0, delay: 150, slope: 0, length: 0, offset: 0, step: 0 } },
                impact: 451,
                impact_height: 92,
            },
            melee('stab', 2655),
        ],
        defend: 2653,
        death: 2654,
    },
    // cap3276: 445, 28+8 per tile (1,000+ samples); 446 on the player
    'ket-zek': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2647,
                // magmaquiris_attack (recorded, 1,822 of 1,822)
                sound: 598,
                attack_range: 10,
                projectile: {
                    travel: 445,
                    profile: { start_height: 128, end_height: 31, delay: 28, slope: 16, length: 0, offset: 32, step: 8 },
                },
                impact: 446,
                impact_height: 0,
            },
            melee('stab', 2644),
        ],
        defend: 2645,
        death: 2646,
    },
    // cap3276: 443, 32+8 per tile
    'tok-xil': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2633,
                attack_range: 10,
                projectile: {
                    travel: 443,
                    profile: { start_height: 64, end_height: 31, delay: 32, slope: 16, length: 0, offset: 32, step: 8 },
                },
            },
            melee('crush', 2628),
        ],
        defend: 2629,
        death: 2630,
    },
    // cap3276, cap3275 and r227: Fire Wave, Confuse, Curse and Weaken with the staff casts; the book's own graphics
    // and flight (our spell profile is the recorded one exactly). Of 99 recorded casts: 82, 8, 5, 4
    'ahrim the blighted': {
        attacks: [
            { style: 'magic', attack_type: 'magic', animation: 1167, spell: 'rs:fire_wave', weight: 82, attack_range: 10 },
            { style: 'magic', attack_type: 'magic', animation: 1163, spell: 'rs:confuse', weight: 8, attack_range: 10 },
            { style: 'magic', attack_type: 'magic', animation: 1165, spell: 'rs:curse', weight: 5, attack_range: 10 },
            { style: 'magic', attack_type: 'magic', animation: 1164, spell: 'rs:weaken', weight: 4, attack_range: 10 },
        ],
        defend: 2079,
    },
    // cap3276, cap3275: bolt 27, 41 then 46+5 per tile; our 2075 is the same animation retimed
    'karil the tainted': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2075,
                attack_range: 8,
                // Recorded, 271 shots of 271: heard five tiles around him
                sound_radius: 5,
                projectile: {
                    travel: 27,
                    profile: { start_height: 39, end_height: 37, delay: 41, slope: 5, length: 5, offset: 11, step: 5 },
                },
            },
        ],
        defend: 424,
        // His shot's sound is the crossbow's, 2695 (recorded, plans/server/review/combat-npcs.md NF-BB-5)
        sounds: { attack: 2695 },
    },
    // cap3279, 1461, 1463, 801: launch 275 at its feet, rock 276 flat (slope 8, offset 128), 46+1 per tile
    'thrower troll': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 1142,
                attack_range: 8,
                projectile: {
                    launch: 275,
                    travel: 276,
                    profile: { start_height: 37, end_height: 37, delay: 31, slope: 8, length: 15, offset: 128, step: 1, launch_height: 0 },
                },
            },
        ],
    },
    // 3886, 3889: Discord, 556 on it, 557 at 40+10 per tile, 558 on the player. Its other two attacks are not in
    // the recordings, so it casts Discord only
    'chaos elemental': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 3149,
                attack_range: 10,
                projectile: {
                    launch: 556,
                    travel: 557,
                    profile: {
                        start_height: 80,
                        end_height: 32,
                        delay: 40,
                        slope: 16,
                        length: 0,
                        offset: 64,
                        step: 10,
                        launch_height: 320,
                    },
                },
                impact: 558,
                impact_height: 128,
            },
        ],
    },
    // 3433 and r227 (about 3,300 Kings' attacks): Water Wave 162, 41+5 per tile; the whirlpool 477 on the target
    'dagannoth prime': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2854,
                // waterwave_cast_and_fire (recorded, 2,065 of 2,065), heard ten tiles off, as the Supreme's and the Spinolyps'
                sound: 213,
                sound_radius: 10,
                attack_range: 10,
                projectile: {
                    travel: 162,
                    profile: { start_height: 55, end_height: 25, delay: 10, slope: 20, length: 31, offset: 50, step: 5 },
                },
                impact: 477,
            },
        ],
        defend: 2852,
        death: 2856,
    },
    // 3433, 1057: the ranged Dagannoths' spines 294, 46+5 per tile
    dagannoth: {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 1343,
                attack_range: 8,
                projectile: {
                    travel: 294,
                    profile: { start_height: 25, end_height: 25, delay: 10, slope: 40, length: 36, offset: 50, step: 5 },
                },
            },
        ],
        death: 1342,
    },
    // 3433 and r227 (808 attacks): about half spines 294 (ranged), half Water Strike 94 (magic), both 46+5 per tile
    spinolyp: {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2868,
                // Its spines alone sound (dagganoth_spines, recorded, 455 of 455); its magic is silent as it is cast
                sound: 1623,
                sound_radius: 10,
                attack_range: 8,
                projectile: {
                    travel: 294,
                    profile: { start_height: 27, end_height: 27, delay: 10, slope: 25, length: 36, offset: 50, step: 5 },
                },
            },
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2868,
                attack_range: 8,
                projectile: {
                    travel: 94,
                    profile: { start_height: 43, end_height: 31, delay: 51, slope: 16, length: -5, offset: 64, step: 5 },
                },
                impact: 95,
            },
        ],
    },
    // r227: spikes 475, 51+5 per tile
    // r226-r238 (264 casts): Water Wave's graphics thrown from the ground, 46+5 per tile, with its sounds
    wallasalki: {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2365,
                attack_range: 8,
                projectile: {
                    travel: 162,
                    profile: { start_height: 25, end_height: 25, delay: 10, slope: 40, length: 36, offset: 50, step: 5 },
                },
                impact: 163,
                sound: 213,
                impact_sound: 214,
                miss_sound: 227,
            },
        ],
    },
    // The ring throwers among them (tzhaar_xil3, 73 throws): 46+5 per tile. The rest only strike, as the wiki has them
    'tzhaar-xil': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2611,
                attack_range: 8,
                projectile: {
                    travel: 442,
                    profile: { start_height: 40, end_height: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5 },
                },
            },
        ],
    },
    // Lost City 377's iron arrow, at a bow's recorded flight (46+5 per tile)
    archer: {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 426,
                attack_range: 8,
                projectile: {
                    launch: 18,
                    travel: 9,
                    profile: { start_height: 40, end_height: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5, launch_height: 96 },
                },
            },
        ],
    },
    // The crystal bow in their hands, by the cache's graphics for it, at an ordinary bow's flight (cap2969)
    'elf warrior': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 426,
                attack_range: 8,
                projectile: {
                    launch: 250,
                    travel: 249,
                    profile: { start_height: 40, end_height: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5, launch_height: 96 },
                },
            },
        ],
    },
    // UNVERIFIED (CB-22): which arrow, and its flight: an archer's iron one. A recording of one shooting would settle it
    'monkey archer': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 1394,
                attack_range: 8,
                projectile: {
                    launch: 18,
                    travel: 9,
                    profile: { start_height: 40, end_height: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5, launch_height: 96 },
                },
            },
        ],
    },
    'monk of zamorak': { attacks: [melee('crush', 422)] },
    // The level 83 of Swan Song casts a Fire Strike's look and sometimes Vulnerability (the OSRS wiki)
    // UNVERIFIED (CB-23): one Vulnerability to three strikes. Recordings would settle it
    'skeleton mage': {
        attacks: [
            { style: 'magic', attack_type: 'magic', animation: 711, spell: 'rs:fire_strike', weight: 3, attack_range: 8 },
            { style: 'magic', attack_type: 'magic', animation: 718, spell: 'rs:vulnerability', weight: 1, attack_range: 8 },
        ],
    },
    // Glarial's Moss Guardian: a blow, and where it misses a magic one (moss-guardian.plugin.ts)
    'moss giant': { attacks: [melee('crush', 4658)] },
    // Both in 2006 (tip.it, 12 October; the RuneScape wiki, 2 September 2007), with the one blow its model has; its magic where it cannot bite
    // (the OSRS wiki). UNVERIFIED (CB-24): the spell shows nothing in the air. A video of the old model would settle it
    'dark beast': {
        // "Always aggressive to the player regardless of how long they have stayed" (the OSRS wiki)
        ignores_tolerance: true,
        attacks: [melee('crush', 2733), { style: 'magic', attack_type: 'magic', animation: 2733, attack_range: 8, weight: 0 }],
    },
    // tzhaar_mej5 and mej7 (8 casts): 46+10 per tile. Beside a player he throws nothing: he breathes tzhaar_firebreath_attack, which burns
    // in the same tick, blocked and shown as a blow (cap558, five of five)
    // UNVERIFIED (CB-17): the breath as often as the staff (5 to 10 in cap558, a League world), and as strong as the thrown fire (it burnt for
    // 4 and 5). Longer recordings of a city Mej fought hand to hand would settle both
    'tzhaar-mej': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2613,
                attack_range: 8,
                min_range: 2,
                projectile: {
                    travel: 440,
                    profile: { start_height: 43, end_height: 31, delay: 51, slope: 16, length: -5, offset: 64, step: 10 },
                },
                miss_sound: 227,
            },
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2613,
                attack_range: 1,
                as_a_blow: true,
                projectile: {
                    launch: 439,
                    profile: {
                        start_height: 43,
                        end_height: 31,
                        delay: 51,
                        slope: 16,
                        length: -5,
                        offset: 64,
                        step: 10,
                        launch_height: 160,
                    },
                },
            },
            { ...melee('crush', 2612), sound: 262 },
        ],
    },
    'dagannoth supreme': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2855,
                sound: 1624,
                sound_radius: 10,
                attack_range: 10,
                projectile: {
                    travel: 475,
                    profile: { start_height: 52, end_height: 25, delay: 10, slope: 40, length: 41, offset: 50, step: 5 },
                },
            },
        ],
        defend: 2852,
        death: 2856,
    },
    // r237 (666 attacks): launch 646 at its feet, 647 at 32+8 per tile, 648 on the target
    torcher: {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 3882,
                // torcher_fire
                sound: 847,
                sound_radius: 10,
                attack_range: 8,
                projectile: {
                    launch: 646,
                    travel: 647,
                    profile: { start_height: 64, end_height: 31, delay: 32, slope: 16, length: 0, offset: 24, step: 8, launch_height: 0 },
                },
                impact: 648,
                impact_height: 0,
            },
        ],
        defend: 3880,
        death: 3881,
    },
    // r237 (845 attacks): 656 with the Torcher's flight, 657 on the target
    defiler: {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 3920,
                attack_range: 8,
                projectile: {
                    travel: 656,
                    profile: { start_height: 64, end_height: 31, delay: 32, slope: 16, length: 0, offset: 24, step: 8 },
                },
                impact: 657,
                impact_height: 92,
            },
        ],
        defend: 3921,
        death: 3922,
    },
    // r227 (401 casts): Fire Blast, the book's own graphics; OSRS casts it with a later sequence, ours is the staff
    // strike cast 1162 (an inference from Jagex's names)
    'infernal mage': {
        attacks: [{ style: 'magic', attack_type: 'magic', animation: 1162, spell: 'rs:fire_blast', attack_range: 8 }],
        defend: 415,
    },
    // r227: 676 from its head; its one recorded flight (r227 91: 52 at six tiles) fitted to 5 a tile, which one point
    // cannot settle
    'giant sea snake': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 4041,
                attack_range: 8,
                projectile: {
                    travel: 676,
                    profile: { start_height: 23, end_height: 31, delay: 32, slope: 15, length: -10, offset: 11, step: 5 },
                },
            },
            melee('crush', 4040),
        ],
        defend: 4038,
        death: 4039,
    },
    // r227: the dagger's lunge 54 times to 14 Saradomin Strikes, so four to one
    'saradomin wizard': {
        attacks: [
            melee('stab', 376, 4),
            { style: 'magic', attack_type: 'magic', animation: 811, spell: 'rs:saradomin_strike', attack_range: 8 },
        ],
        defend: 378,
    },
    // r233 (about 135 attacks): bite 2985, tail 2986, and the iceball 2989 whose impact 502 lands at once (its
    // projectile carries an end before its start, so its flight is never drawn); 6 ticks for every style. Its icy
    // breath (2988) is left out: it wants the elemental shield's rules, which are not built
    // Section 3f's second table (all ids ours). Blamish snails (r231, 366 spits): 1277 every 6 ticks, spitting the
    // curse graphic (109; 32 -> 124, so 8 -> 31 here; start 20, angle 10, progress 56, 46 + 10 a tile), sound 790
    'myre blamish snail': BLAMISH_SNAIL,
    'blood blamish snail': BLAMISH_SNAIL,
    'bruise blamish snail': BLAMISH_SNAIL,
    'ochre blamish snail': BLAMISH_SNAIL,
    'bark blamish snail': BLAMISH_SNAIL,
    // Broodoo victims (35 casts): Entangle's cast (710) with its glow (177 at 92), the bind's flight (178; 180 -> 0, so
    // 45 -> 0; start 75, angle 16, progress 64, 46 + 10 a tile) and impact (181 at 124), sound 151, hit 1266. Which of
    // the three drains what (OSRS's broodoo colours) is not written
    'broodoo victim': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 710,
                attack_range: 8,
                projectile: {
                    launch: 177,
                    travel: 178,
                    profile: { start_height: 45, end_height: 0, delay: 75, slope: 16, length: -29, offset: 64, step: 10 },
                },
                impact: 181,
                impact_height: 124,
            },
        ],
        sounds: { attack: 151, defend: 1266 },
    },
    // Giant snails: their spit (3724; 628 at 64 -> 64, so 16; start 30, angle 12, progress 75, 20 + 5 a tile; impact
    // 629 at 64), sounds 790/789. Their melee 3723 is recorded too, but the wiki gives them ranged only and how often
    // they bite is not known, so it is not written
    'giant snail': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 3724,
                attack_range: 7,
                projectile: {
                    travel: 628,
                    profile: { start_height: 16, end_height: 16, delay: 30, slope: 12, length: -10, offset: 75, step: 5 },
                },
                impact: 629,
                impact_height: 64,
            },
        ],
        defend: 3726,
        death: 3727,
        sounds: { attack: 790, defend: 789 },
    },
    // Research's SLAYER-2006.md section 4 (105 attacks recorded; our 2006 cache spells it "specter"): the goo is its
    // one attack, used whether the player wears a nose peg or not. 1507 with 334 on itself at 500, the goo flying (335;
    // 244 -> 160, a projectile's quarter so 61 -> 40; start 32, angle 5, progress 0; 36 + 10 a tile, at least 56) and
    // landing on the player (336 at 320; a graphic's height is the same in both). Without a peg its drain and its hit
    // through prayers are slayer.plugin.ts's
    'aberrant specter': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 1507,
                attack_range: 8,
                projectile: {
                    launch: 334,
                    travel: 335,
                    profile: { start_height: 61, end_height: 40, delay: 32, slope: 5, length: 4, offset: 0, step: 10, launch_height: 500 },
                },
                impact: 336,
                impact_height: 320,
                sound: 272,
                impact_sound: 273,
            },
        ],
        defend: 1509,
        death: 1508,
        sounds: { attack: 272, defend: 275, death: 274 },
    },
    // Research's SLAYER-2006.md: the wall beast once out of its hole (1827), its claw 1802, defend 1803, death 1804, the
    // swipe 897; the hole and its grab (1806 start, 1805 foiled by the spiny helmet, 1800/1801 appear and go) are
    // wall-beast.plugin.ts's. The wiki gives it melee only, and no NPC has its look to borrow
    // Its sounds: wall_beast_attack, _hit, _death (Jagex's names; plans/server/review/combat-npcs.md NF-WB-8); the swipe
    // (897) is the grab's, wall-beast.plugin.ts's
    'wall beast': {
        attacks: [melee('crush', 1802)],
        defend: 1803,
        death: 1804,
        sounds: { attack: 893, defend: 896, death: 894 },
        always: true,
    },
    // The Barrows tunnels' bloodworm (2031, OSRS 1678): its sequences by their Jagex names, the same ids as ours (stand
    // 2071 bloodworm_ready, walk 2069), attack 2070, block 2072, death 2073, all on its own skeleton. The wiki gives a
    // stab only. Its sounds are named leech_* (recorded). 2004scape predates Barrows
    bloodworm: {
        attacks: [melee('stab', 2070)],
        defend: 2072,
        death: 2073,
        // leech_suck in its attack tick (recorded, cap #3276), leech_hit, leech_death
        // (plans/server/review/combat-npcs.md NF-BW-5)
        sounds: { attack: 604, defend: 603, death: 602 },
        always: true,
        // "Aggressive to any player regardless of level" (the OSRS wiki)
        traits: { hunts_any_level: true },
    },
    // Section 5: drafts from Jagex data, no recording existing. Sequence and spot anim ids are Jagex's names'
    // (gamevals 2327) where our cache has the same id and the animation fits our model; styles, max hits and speeds are
    // the wiki's. Thrown flights use the thrown-weapon profile (no projectile timing is known for any of
    // them); weights where an NPC has two ways are equal unless said.
    // UNVERIFIED (CB-3): what is borrowed, here and where a champion, the roc or the sea troll queen says so, is ours.
    // Recordings of them would settle it
    'imp champion': {
        attacks: [
            melee('stab', 2954),
            { style: 'ranged', attack_type: 'ranged', animation: 2955, attack_range: 7, projectile: { launch: 493, travel: 494 } },
        ],
        // The imp's block and death: on the champion's frame group (426), so they fit
        defend: 170,
        death: 172,
    },
    // Its glow on itself and the drain's impact on the target, nothing flying; the wiki's prayer drain is not written
    // (by how much is not known)
    'goblin champion': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 2964,
                attack_range: 7,
                projectile: { launch: 488 },
                impact: 489,
            },
        ],
        // The goblin's block and death, on the champion's frame group (421)
        defend: 312,
        death: 313,
        sounds: { attack: 470 },
    },
    // The Kalphite Hive and Lair (LC 377 area_kalphite, its own work for the lair of Sep 2004): a blow with the
    // mandibles or the claws, one or the other at even odds; Jagex's sounds by name (2327 gamevals). Set in their
    // configs: the soldiers' poison (severity 20, a first hit of 4) and the guardians' (30, 6), LC's and the OSRS
    // wiki's alike, and the lair's own workers (1156) aggressive, as the wiki has only the lower level's
    'kalphite worker': {
        attacks: [melee('crush', 1184), melee('crush', 1185)],
        defend: 1186,
        death: 1190,
        sounds: { attack: 571, defend: 573, death: 572 },
        always: true,
    },
    'kalphite soldier': {
        attacks: [melee('crush', 1184), melee('crush', 1185)],
        defend: 1186,
        death: 1190,
        sounds: { attack: 567, defend: 569, death: 568 },
        always: true,
    },
    'kalphite guardian': {
        attacks: [melee('crush', 1184), melee('crush', 1185)],
        defend: 1186,
        death: 1190,
        sounds: { attack: 560, defend: 562, death: 561 },
        always: true,
    },
    // Two of the four slayer families LC 377 lacks (research's SLAYER-FAMILIES.md, Jagex's names; the wiki's stats). The
    // cave slime's sounds are a needs-source row (none named), so it has none
    'cave slime': { attacks: [melee('stab', 1789)], defend: 1791, death: 1792, always: true },
    'harpie bug swarm': {
        attacks: [melee('crush', 3110)],
        defend: 3109,
        death: 3111,
        sounds: { attack: 2743, defend: 2745, death: 2744 },
        always: true,
    },
    // The cave bug (the level-6 one; the others came in March 2007): its sequences and sounds by Jagex's names
    // (plans/server/review/combat-slayer-monsters.md SM-BUG-2/3), the wiki's stats (HP 5; LC's 6 is wrong)
    'cave bug': {
        attacks: [melee('stab', 1777)],
        defend: 1775,
        death: 1778,
        sounds: { attack: 1577, defend: 1580, death: 1578 },
        always: true,
        traits: { regeneration_ticks: 5 },
    },
    // Slayer families LC 377 skill_slayer (#148) configures whole (slayer_monsters.npc; the abyssal ones
    // areas/area_abyss/configs/abyss.npc): their attack, defend and death sequences and sounds, each the same id in our
    // cache under the same Jagex name; the wiki's styles, max hits and stats. Their extras (the abyssal demon's
    // teleports, the nechryael's death spawn, salt and icy water) are slayer.plugin.ts's. The cave crawler poisons, its
    // first poison hit 8 (the OSRS wiki's "Yes (8)", LC's severity 36), set in its config
    'abyssal demon': {
        attacks: [melee('stab', 1537)],
        defend: 2309,
        death: 1538,
        sounds: { attack: 276, defend: 278, death: 277 },
        always: true,
    },
    nechryael: {
        attacks: [melee('crush', 1528)],
        defend: 1531,
        death: 1530,
        sounds: { attack: 645, defend: 647, death: 646 },
        always: true,
    },
    // Its own death 1518 (framemap 805, as its stand); 1520 gargoyle_boom is the broken gargoyle's (1611, framemap 806),
    // which the rock hammer turns it into
    gargoyle: {
        attacks: [melee('slash', 1517)],
        defend: 1519,
        death: 1518,
        sounds: { attack: 428, defend: 430, death: 429 },
        always: true,
    },
    // It looks two tiles about it (the OSRS wiki and LC 377 alike), and heals a hitpoint every five ticks, as cave bugs,
    // cave crawlers and banshees do; a skeletal wyvern every ten (Mod Ash, on the OSRS wiki)
    // UNVERIFIED (SV-5): that they healed so in 2006. A film of one left alone at low hitpoints would settle it
    kurask: {
        attacks: [melee('crush', 1512)],
        defend: 1514,
        death: 1513,
        sounds: { attack: 588, defend: 590, death: 589 },
        always: true,
        aggression_radius: 2,
        traits: { regeneration_ticks: 5 },
    },
    turoth: { attacks: [melee('stab', 1595)], defend: 1596, death: 1597, sounds: { attack: 873, defend: 875, death: 874 }, always: true },
    jelly: { attacks: [melee('magic', 1586)], defend: 1585, death: 1587, sounds: { attack: 547, defend: 550, death: 549 }, always: true },
    'cave crawler': {
        attacks: [melee('stab', 227)],
        defend: 1504,
        death: 228,
        sounds: { attack: 341, defend: 343, death: 342 },
        always: true,
        traits: { regeneration_ticks: 5 },
    },
    // The big hands' four wiki rows differ only in Defence (10, 9, 7, 7); LC's are 7, as OSRS 453's
    'crawling hand': {
        attacks: [melee('crush', 1592)],
        defend: 1591,
        death: 1590,
        sounds: { attack: 377, defend: 379, death: 378 },
        always: true,
        prefer_row: '453',
    },
    rockslug: {
        attacks: [melee('crush', 1567)],
        defend: 1565,
        death: 1568,
        sounds: { attack: 729, defend: 731, death: 730 },
        always: true,
    },
    'desert lizard': {
        attacks: [melee('crush', 2776)],
        defend: 2777,
        death: 2778,
        sounds: { attack: 605, defend: 607, death: 606 },
        always: true,
    },
    'small lizard': {
        attacks: [melee('crush', 2776)],
        defend: 2777,
        death: 2778,
        sounds: { attack: 605, defend: 607, death: 606 },
        always: true,
    },
    lizard: { attacks: [melee('crush', 2776)], defend: 2777, death: 2778, sounds: { attack: 605, defend: 607, death: 606 }, always: true },
    // The leech slashes (the wiki); their hit and death sounds by Jagex's names (abyssal_leech_*, abyssal_walker_*)
    'abyssal leech': {
        attacks: [melee('slash', 2181)],
        defend: 2182,
        death: 2183,
        sounds: { attack: 232, defend: 231, death: 230 },
        always: true,
        // A quarter (LC 377's combat_xp_multiplier, and the OSRS wiki)
        traits: { experience_share: 0.25 },
    },
    'abyssal walker': {
        attacks: [melee('crush', 2192)],
        defend: 2193,
        death: 2194,
        sounds: { attack: 233, defend: 235, death: 234 },
        always: true,
        // A quarter (LC 377's combat_xp_multiplier, and the OSRS wiki)
        traits: { experience_share: 0.25 },
    },
    // The Fight Caves' melee fighters (research's NPC-ATTACKS.md cap3276 for the Tz-Kek and Yt-MejKot; the Tz-Kih by
    // Jagex's firebat names), each the same id in our cache; the wiki's stats. Their specials are fight-caves.plugin.ts's
    'tz-kih': { attacks: [melee('stab', 2621)], defend: 2622, death: 2620, sounds: { attack: 291, defend: 296, death: 295 }, always: true },
    'tz-kek': {
        attacks: [melee('crush', 2625)],
        defend: 2626,
        death: 2627,
        sounds: { attack: 595, defend: 597, death: 596 },
        always: true,
    },
    'yt-mejkot': {
        attacks: [melee('crush', 2637)],
        defend: 2635,
        death: 2638,
        sounds: { attack: 608, defend: 610, death: 609 },
        always: true,
    },
    // Jad's healers: the Yt-MejKot's rig (its stand and walk), so its sequences (GUESS: none recorded for the HurKot)
    'yt-hurkot': {
        attacks: [melee('crush', 2637)],
        defend: 2635,
        death: 2638,
        sounds: { attack: 608, defend: 610, death: 609 },
        always: true,
    },
    // The cockatrice and the basilisk, LC 377 skill_slayer (#148), slayer_monsters.npc: their melee at a player with a
    // mirror shield (the wiki's styles and max hits), and their gaze at one without, from up to 5 tiles (attackrange=5),
    // which slayer.plugin.ts makes the turn; the gaze's flight is LC's player_projectile call, marked "TODO: recheck
    // this" there: UNVERIFIED (CB-4). Same ids in our cache: cockatrice 1562/1560/1563, zap 75; basilisk 1546/1547/1548, zap 324
    cockatrice: {
        attacks: [melee('stab', 1562), gaze(1562, 75, 23)],
        defend: 1560,
        death: 1563,
        sounds: { attack: 363, defend: 365, death: 364 },
        always: true,
    },
    basilisk: {
        attacks: [melee('slash', 1546), gaze(1546, 324, 16)],
        defend: 1547,
        death: 1548,
        sounds: { attack: 287, defend: 290, death: 289 },
        always: true,
    },
    // The level-3 gnomes (ours 2249/2251 = OSRS 5968/5970), the gnome troops (2247/2248 = 5966/5967) and the Gnome
    // Archer (3814 = 6097), research's NPC-ATTACKS.md section 6, matched by name and level (OSRS remodelled them). One
    // skeleton (stand 195): the bow 190 (Jagex's 2004 midget_attackbow), the punch 191, block 193, death 196. The arrow
    // is captured (cap4155, 821, 822, OSRS troop and archer; 2004scape the same): 18 on the gnome at 48, 9 flying from
    // 100 to 146, a projectile's quarter so 25 -> 36; start 41, angle 15, progress 11, 46 + 5 a tile. Sounds by name:
    // arrowlaunch2 2693, gnome_hit 455, gnome_death 454. The wiki's styles, max hits and speeds (the capture's interval
    // of 4 fits all but the archer, which the wiki gives 6, kept); the reach of 6 is 2004scape's and LC 377's; the
    // gnomes' equal weights are ours: UNVERIFIED (CB-6), a longer recording would settle them
    gnome: { attacks: [melee('crush', 191), GNOME_ARROW], defend: 193, death: 196, sounds: GNOME_SOUNDS, always: true },
    'gnome troop': { attacks: [GNOME_ARROW], defend: 193, death: 196, sounds: GNOME_SOUNDS, always: true },
    'gnome archer': { attacks: [GNOME_ARROW], defend: 193, death: 196, sounds: GNOME_SOUNDS, always: true },
    // The Abyss's guardian (ours 2264, OSRS 2585): Jagex's abyssal_pyramid sequences, ours by id from its stand (2185
    // abyssal_pyramid_ready) and walk (2184), all on its skeleton (framemap 10): melee 2187, ranged 2186, block 2188,
    // death 2189. Its missile is spot anim 407 pyramid_attack, model 7463 beside the guardian's own 7462; flown with no
    // launch graphic (none has its name). The wiki's stab and ranged, max 11 both, every 4 ticks. Which it
    // uses is world/abyss/guardian.plugin.ts's, so the weights here decide nothing. UNVERIFIED (CB-7): the reach of 7 and
    // the missile's flight are ours; a recording would settle them. Its
    // sounds are Jagex's fourface_*: 236 its blow, 239 its missile, 238 hit, 237 death. Research's only recordings
    // (r226) are not ported
    'abyssal guardian': {
        attacks: [
            { ...melee('stab', 2187), sound: 236 },
            { style: 'ranged', attack_type: 'ranged', animation: 2186, attack_range: 7, projectile: { travel: 407 }, sound: 239 },
        ],
        defend: 2188,
        death: 2189,
        sounds: { defend: 238, death: 237 },
        always: true,
        // A quarter (LC 377's combat_xp_multiplier, and the OSRS wiki)
        traits: { experience_share: 0.25 },
    },
    'hobgoblin champion': {
        attacks: [{ style: 'ranged', attack_type: 'ranged', animation: 2959, attack_range: 7, projectile: { launch: 490, travel: 491 } }],
        // The hobgoblin's block and death, on the champion's frame group (425)
        defend: 165,
        death: 167,
        sounds: { defend: 473 },
    },
    // Its club fits our model probably, not provably (its stand is the plain ghoul's); it keeps its distance if the
    // player keeps theirs, as its farthest reach is its throw
    'ghoul champion': {
        attacks: [
            melee('crush', 2967),
            { style: 'ranged', attack_type: 'ranged', animation: 2968, attack_range: 7, projectile: { launch: 495, travel: 496 } },
        ],
        // The only block and death on its attacks' frame group (223) are the zombie champion's: a probable fit
        defend: 2926,
        death: 2925,
        sounds: { attack: 441 },
    },
    // Remodelled before our build (29 Aug 2006): the updated demon's sequences, not the champions_lesserdemon_* made for
    // the old model. UNVERIFIED (CB-3): the fireball flies as Ahrim's Fire Wave does
    'lesser demon champion': {
        attacks: [
            melee('slash', 4680),
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 4630,
                attack_range: 7,
                projectile: {
                    launch: 497,
                    travel: 498,
                    profile: { start_height: 43, end_height: 31, delay: 51, slope: 16, length: -5, offset: 64, step: 10 },
                },
            },
        ],
        defend: 4676,
        death: 4677,
        sounds: { attack: 396, defend: 402, death: 401 },
    },
    // UNVERIFIED (CB-3), all of it: no champion sequence exists for our model (a human archer), so a human bow shot (426) and a
    // bronze arrow (10), with a human's block and death
    'skeleton champion': {
        attacks: [{ style: 'ranged', attack_type: 'ranged', animation: 426, attack_range: 7, projectile: { travel: 10 } }],
        defend: 425,
        death: 836,
    },
    // Mostly the headbutt, sometimes spores (three to one: UNVERIFIED (NS-10), from the wiki's "occasionally"; a longer
    // recording would settle it). The spores fly (576, recorded r227 #86: 92 -> 124 in OSRS units so 23 -> 31, start
    // 14, end 24 next to the target, angle 0, progress 64) with zygo_spore_cast_and_fire (1965), set in the configs.
    // Its emerging from the fungus (3330 with 577/578) is not written. The adolescent (3346) has sounds of its own,
    // 1960/1962/1961, set in its config (this table is by name, and both sizes share it)
    zygomite: {
        attacks: [
            melee('magic', 3326, 3),
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 3326,
                attack_range: 1,
                weight: 1,
                projectile: {
                    travel: 576,
                    profile: { start_height: 23, end_height: 31, delay: 14, slope: 0, length: 10, offset: 64, step: 0 },
                },
                max_from: 'ranged',
            },
        ],
        defend: 3325,
        death: 3327,
        sounds: { attack: 1968, defend: 1970, death: 1969 },
    },
    // Peck, wing buffet and rock, equally: UNVERIFIED (CB-3). Not written: the buffet's knockback and stun, and the rock's being
    // dodged (it is aimed at a tile in OSRS; here at the player). UNVERIFIED (CB-3): the rock flies as a thrown weapon does
    'giant roc': {
        attacks: [
            melee('crush', 5024),
            melee('crush', 5023),
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 5025,
                attack_range: 7,
                projectile: { launch: 857, travel: 856 },
                impact: 855,
            },
        ],
        defend: 5026,
        death: 5027,
        sounds: { attack: 3195, defend: 3194, death: 3192 },
    },
    // Her spell "more often" than her blow (two to one: UNVERIFIED (CB-3)). No graphics of hers exist and the wiki
    // likens the spell to Water Wave, so UNVERIFIED (CB-3): Water Wave's (161 cast, 162 flight, 163 impact), flying as
    // Dagannoth Prime's 162 does. The prayer she drains from one who stands off with a protection prayer on is not
    // written
    'sea troll queen': {
        attacks: [
            melee('crush', 3991),
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 3992,
                attack_range: 8,
                weight: 2,
                projectile: {
                    launch: 161,
                    travel: 162,
                    profile: { start_height: 55, end_height: 25, delay: 10, slope: 20, length: 31, offset: 50, step: 5 },
                },
                impact: 163,
            },
        ],
        defend: 3990,
        death: 3993,
        sounds: { attack: 857, defend: 859, death: 858 },
    },
    // The Barrows brothers' melee (research/BARROWS-SETS.md: r234 and r227 recordings, ids ours): one attack each, its
    // style the wiki's; every brother is struck with 1339 and dies with 1338 (wight_hit, wight_death). Their effects
    // (Dharok's rising damage, Verac through prayer, Guthan's heal, Torag's drain) are barrows-sets.plugin.ts's
    'dharok the wretched': {
        attacks: [melee('slash', 2067)],
        defend: 424,
        death: 836,
        sounds: { attack: 1319, defend: 1339, death: 1338 },
        always: true,
    },
    // Recorded with the spear stab 2080 though the wiki gives his style as crush
    'guthan the infested': {
        attacks: [melee('crush', 2080)],
        defend: 430,
        death: 836,
        sounds: { attack: 1325, defend: 1339, death: 1338 },
        always: true,
    },
    // 2062, which Jagex named barrow_guthan_crush, is the flail Verac swings
    'verac the defiled': {
        attacks: [melee('stab', 2062)],
        defend: 2063,
        death: 836,
        sounds: { attack: 1333, defend: 1339, death: 1338 },
        always: true,
    },
    // His hammers (2068), not the human punch a fallback gave him
    'torag the corrupted': {
        attacks: [melee('crush', 2068)],
        defend: 424,
        death: 836,
        sounds: { attack: 1330, defend: 1339, death: 1338 },
        always: true,
    },
    // Section 3f, every transcript scanned (r224-r238): melee from beside the player, nothing flying, every 4 ticks.
    // Neither is stopped by a protection prayer: the gorak's kicks "ignore prayer" (the RuneScape wiki of December 2007),
    // the death spawn's by the OSRS wiki and LC 377's script (UNVERIFIED, SV-4: no source of 2006-07; a film would settle
    // it). A demon, whose blows auto-retaliate does not answer and which a player may log out from, losing interest in one
    // who "moves several tiles away" (the wiki of November 2007; 7 tiles, the OSRS wiki)
    'death spawn': {
        attacks: [melee('slash', 1540)],
        defend: 1542,
        death: 1541,
        traits: { demon: true, ignores_single_way: true, unnoticed: true, ignores_protection_prayers: true, loses_interest_beyond: 7 },
    },
    // The icefiend fights with the pyrefiend's sequences, a magical melee; its own sound 531
    icefiend: { attacks: [melee('magic', 1582)], defend: 1581, death: 1580, sounds: { attack: 531 } },
    gorak: {
        attacks: [melee('crush', 4300)],
        defend: 4301,
        death: 4302,
        sounds: { attack: 2867 },
        traits: { ignores_protection_prayers: true },
    },
    // The battle tortoise's riders (r238, a few samples each, so one point each for the flight): the gnome archer's
    // bronze arrow (10; 180 -> 100, so 45 -> 25 here; start 2, angle 10, progress 3; 50 at seven tiles, fitted to 5 a
    // tile) and the mage's iceball (500; 190 -> 100; start 0, angle 10, progress 10; 75 at five tiles). Which of the
    // tortoise's own sequences (3957-3960) is its crush is not known, so its bite is not written; the riders equally
    tortoise: {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 3954,
                attack_range: 7,
                projectile: {
                    travel: 10,
                    profile: { start_height: 45, end_height: 25, delay: 2, slope: 10, length: 13, offset: 3, step: 5 },
                },
            },
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 3956,
                attack_range: 7,
                projectile: {
                    travel: 500,
                    profile: { start_height: 47, end_height: 25, delay: 0, slope: 10, length: 50, offset: 10, step: 5 },
                },
            },
        ],
        defend: 3961,
    },
    // r231 (175 attacks, NPC-ATTACKS.md section 3e): 1557 every 4 ticks, nothing flying and no graphic: the wiki's
    // "ranged melee", a ranged blow from beside the target that lands as a swing does. The wiki's 16 without a facemask
    // is not written (no rule raises an NPC's max hit for what its target wears): it hits up to the wiki's 8
    'dust devil': {
        attacks: [
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 1557,
                attack_range: 1,
                projectile: { profile: { start_height: 0, end_height: 0, delay: 0, slope: 0, length: 0, offset: 0, step: 0 } },
            },
        ],
        defend: 1555,
        death: 1558,
        sounds: { attack: 414, defend: 416, death: 415 },
    },
    'skeletal wyvern': {
        attacks: [
            melee('stab', 2985),
            melee('slash', 2986),
            {
                style: 'ranged',
                attack_type: 'ranged',
                animation: 2989,
                attack_range: 8,
                projectile: { profile: { start_height: 0, end_height: 0, delay: 0, slope: 0, length: 0, offset: 0, step: 0 } },
                impact: 502,
                impact_height: 0,
            },
        ],
        defend: 2983,
        death: 2987,
        traits: { regeneration_ticks: 10 },
    },
    // r233 (one to three casts each): each its element's Strike, cast with our staff strike 1162 (OSRS casts with a
    // later sequence; an inference from Jagex's names). Weaken was seen once each from Fire and Air, too thin to weigh,
    // and is left out
    'fire wizard': {
        attacks: [{ style: 'magic', attack_type: 'magic', animation: 1162, spell: 'rs:fire_strike', attack_range: 8 }],
        defend: 415,
    },
    'water wizard': {
        attacks: [{ style: 'magic', attack_type: 'magic', animation: 1162, spell: 'rs:water_strike', attack_range: 8 }],
        defend: 415,
    },
    'earth wizard': {
        attacks: [{ style: 'magic', attack_type: 'magic', animation: 1162, spell: 'rs:earth_strike', attack_range: 8 }],
        defend: 415,
    },
    // Air Strike was not caught; the air wizard is taken to cast its element's as the others do theirs
    'air wizard': {
        attacks: [{ style: 'magic', attack_type: 'magic', animation: 1162, spell: 'rs:wind_strike', attack_range: 8 }],
        defend: 415,
    },
    // r227, cap3275 and earlier: the slayer monsters' magical melee, their recorded blows, blocks and deaths
    'cave horror': { attacks: [melee('magic', 4234), melee('magic', 4235)], defend: 4232, death: 4233 },
    banshee: { attacks: [melee('magic', 1523)], defend: 1525, death: 1524, traits: { regeneration_ticks: 5 } },
    // Sounds by Jagex's names, our ids by their bytes (sound-names.json); the review's SM-PYRE-2, SM-BLV-2
    pyrefiend: { attacks: [melee('magic', 1582)], defend: 1581, death: 1580, sounds: { attack: 696, defend: 698, death: 697 } },
    bloodveld: { attacks: [melee('magic', 1552)], defend: 1550, death: 1553, sounds: { attack: 312, defend: 314, death: 313 } },
    // cap3275: Water Strike and Confuse, the book's own spells. OSRS casts them with later "walkmerge" sequences that
    // are not in 435; ours are the strike and confuse casts (711, 716), an inference from Jagex's names
    'dark wizard': {
        attacks: [
            { style: 'magic', attack_type: 'magic', animation: 711, spell: 'rs:water_strike', attack_range: 8 },
            { style: 'magic', attack_type: 'magic', animation: 716, spell: 'rs:confuse', attack_range: 8 },
        ],
        defend: 425,
        death: 836,
    },
    // cap4155: 3968, the wyvern's iceball 500, 41 then 46+5 per tile
    'gnome mage': {
        attacks: [
            {
                style: 'magic',
                attack_type: 'magic',
                animation: 3968,
                // ice_cast
                sound: 171,
                attack_range: 8,
                projectile: {
                    travel: 500,
                    profile: { start_height: 25, end_height: 37, delay: 41, slope: 15, length: 5, offset: 0, step: 5 },
                },
            },
        ],
    },
};

/** The wiki's max hit for a style: the one it names for that style, or its only one. */
const maxHitFor = (row: MonsterRow, style: 'melee' | 'ranged' | 'magic'): number | undefined => {
    const hits = (row.max_hit ?? []).map(text => ({
        value: Number.parseInt(text, 10),
        style: (text.match(/\(([^)]+)\)/)?.[1] ?? '').toLowerCase(),
    }));
    const named = hits.find(hit => hit.style === style || (style === 'melee' && ['stab', 'slash', 'crush'].includes(hit.style)));
    // Else the one the wiki gives no condition (a dust devil's 8, beside its 16 without a facemask)
    const value = named?.value ?? hits.find(hit => hit.style === '' || hit.style === 'normal')?.value;
    return value !== undefined && Number.isFinite(value) ? value : undefined;
};

/**
 * Our NPCs (by id) that take no part in actor occupancy (`block_walk: "none"`): they neither mark the tiles they stand
 * on nor are stopped by marked ones, as OSRS leaves most bosses out of the mechanic. Source: Kris's rune-server thread
 * "Entity blocking and stacking mechanic" (2021, research/rune-server/699367.md; MOVEMENT.md section 4) and the list
 * of OSRS ids Chivvon posted under it, matched to ours by Jagex's names (research/gamevals-2327/2327-npc.txt), since
 * OSRS renumbered its NPCs. Kris calls the list unconfirmed apart from God Wars. A boss not named in it keeps the
 * default `npc`: that is a gap in the evidence, not a finding.
 */
const BLOCK_WALK_NONE: Record<number, string> = {
    // barrows_ahrim .. barrows_verac (OSRS 1672-1677)
    2025: 'Ahrim the Blighted',
    2026: 'Dharok the Wretched',
    2027: 'Guthan the Infested',
    2028: 'Karil the Tainted',
    2029: 'Torag the Corrupted',
    2030: 'Verac the Defiled',
    // chaoselemental (OSRS 2054)
    3200: 'Chaos Elemental',
    // An inference: the list names only the clan cup's copies of the Kings (clancup_dagcave_*_boss, OSRS 6496-6498),
    // taken to do as the Kings themselves do. UNVERIFIED (MR-6): that other NPCs walk through the Kings, and through the
    // Kalphite Queen below. A recording of an NPC on such a tile, or kept off it, would settle it
    2881: 'Dagannoth Supreme',
    2882: 'Dagannoth Prime',
    2883: 'Dagannoth Rex',
    // An inference as for the Kings: only the clan cup's copies are named (clancup_kalphite_queen and _flyingqueen,
    // OSRS 6500-6501); these are the lair's forms, 1159 the one between them. 3835 and 3836, Kalphite Queens with no
    // known place, are left as they are
    1158: 'Kalphite Queen',
    1159: 'Kalphite Queen',
    1160: 'Kalphite Queen',
    // One's own cats, of six colours each: nothing is to be kept off its way by one (Lost City has blockwalk=none on the grown ones)
    761: 'Kitten',
    762: 'Kitten',
    763: 'Kitten',
    764: 'Kitten',
    765: 'Kitten',
    766: 'Kitten',
    768: 'Cat',
    769: 'Cat',
    770: 'Cat',
    771: 'Cat',
    772: 'Cat',
    773: 'Cat',
    774: 'Overgrown cat',
    775: 'Overgrown cat',
    776: 'Overgrown cat',
    777: 'Overgrown cat',
    778: 'Overgrown cat',
    779: 'Overgrown cat',
};

export interface OsrsImportReport {
    written: string[];
    // NPCs given `block_walk: "none"` from BLOCK_WALK_NONE
    blockWalkNone: string[];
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
    // Jagex's names, all three or none: Lost City 377's npc.pack, and OSRS's NPCs and sequences
    identity?: { npcs377: string; npcsOsrs: string; sequences: string };
}

/** A Jagex name list's `id<TAB>name` lines, by name. */
const readNames = (path: string): Map<string, number> =>
    new Map(
        readFileSync(path, 'utf8')
            .split('\n')
            .filter(line => line.includes('\t'))
            .map(line => {
                const [id, name] = line.split('\t');
                return [name.trim(), Number(id)];
            }),
    );

const pruned = (object: Record<string, number | undefined>) =>
    Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as Record<string, number>;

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
    return {
        animations: pruned({
            attack: seqs.get(params.attack_anim ?? ''),
            defend: seqs.get(params.defend_anim ?? ''),
            death: seqs.get(params.death_anim ?? ''),
        }),
        sounds: pruned({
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
    const sounds = readNames(paths.soundNames);
    const names377 = new Map(paths.identity ? [...readPack(paths.identity.npcs377)].map(([name, id]) => [id, name]) : []);
    const osrsIds = paths.identity ? readNames(paths.identity.npcsOsrs) : new Map<string, number>();
    const sequences = paths.identity ? readNames(paths.identity.sequences) : new Map<string, number>();
    const idOf = (names: Map<string, number>, name: string | number | undefined): number | undefined => {
        if (typeof name === 'number') {
            return name;
        }
        if (name !== undefined && !names.has(name)) {
            throw new Error(`npc-looks.ts names ${name}, which Jagex's list does not have`);
        }
        return name === undefined ? undefined : names.get(name);
    };
    /** The looks npc-looks.ts gives this NPC, by Jagex's name for it, and its id in OSRS. */
    const identityOf = (id: number) => {
        const name = names377.get(id);
        const looks = LOOKS.find(({ of }) => name !== undefined && of.test(name));
        if (!looks) {
            return undefined;
        }
        return {
            osrsId: String(osrsIds.get(name!)),
            reach: looks.reach,
            looks: {
                animations: pruned({
                    attack: idOf(sequences, looks.attack),
                    defend: idOf(sequences, looks.defend),
                    death: idOf(sequences, looks.death),
                }),
                sounds: pruned({
                    attack: idOf(sounds, looks.sounds?.attack),
                    defend: idOf(sounds, looks.sounds?.defend),
                    death: idOf(sounds, looks.sounds?.death),
                }),
            },
        };
    };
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
        blockWalkNone: [],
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
            | {
                  name?: string;
                  size?: number;
                  combat_level?: number;
                  options?: (string | null)[];
                  animations?: { stand?: number; walk?: number };
              }
            | undefined;
        if (entry.combat || entry.extends || !cache?.options?.includes('Attack')) {
            return null;
        }
        const id = npcIds[key];
        // 2004scape's own NPCs are the 2004scape import's
        const identity = id === undefined ? undefined : identityOf(id);
        if (id === undefined || (definitions.has(id) && !identity)) {
            return null;
        }
        // By OSRS's spelling where our 2006 cache spells the name otherwise
        const ourName = (cache.name ?? '').toLowerCase();
        const sameName = (byName.get(OSRS_NAMES[ourName] ?? ourName) ?? []).filter(row => row.combat_level === cache.combat_level);
        // The same creature by its id there, whatever it is called (our Desert snake is a Snake, Canifis's Men have names)
        const exact = identity
            ? monsters.filter(row => row.id?.includes(identity.osrsId) && row.combat_level === cache.combat_level && row.hitpoints)
            : [];
        const rows = exact.length > 0 ? exact : sameName;
        if (rows.length === 0) {
            report.unmatched.push(`${key} (${cache.name} ${cache.combat_level})`);
            return null;
        }
        const preferred = CAPTURED[ourName]?.prefer_row;
        const chosen = preferred ? rows.filter(row => row.id?.includes(preferred)) : [];
        if (chosen.length === 0 && (new Set(rows.map(fightOf)).size !== 1 || !rows[0].hitpoints)) {
            report.ambiguous.push(`${key} (${cache.name} ${cache.combat_level})`);
            return null;
        }
        const row = chosen[0] ?? rows[0];
        const styles = (row.attack_style ?? []).map(style => style.toLowerCase());
        const meleeStyles = styles.filter(style => MELEE[style]);
        // The recordings' attacks, for an NPC the wiki gives a ranged or magic style (a name's melee kinds, the
        // Dagannoths that only bite, go the melee way)
        const named = CAPTURED[(cache.name ?? '').toLowerCase()];
        const captured = meleeStyles.length !== styles.length || named?.always ? named : undefined;
        if (!captured && (meleeStyles.length === 0 || meleeStyles.length !== styles.length)) {
            report.notMelee.push(`${key} (${cache.name} ${cache.combat_level}: ${styles.join('/') || 'no style'})`);
            return null;
        }
        if (!relative(paths.npcsDir, file).startsWith('imported') && !options.hand) {
            report.handWritten.push(`${key} (${relative(paths.npcsDir, file)})`);
            return null;
        }

        // A human with no clear kin fights as 2004scape fights a human that names nothing: its defaults
        const looks =
            identity?.looks ??
            borrowedLooks(all2004, seqs, sounds, cache.animations?.stand, cache.animations?.walk) ??
            (cache.animations?.stand === HUMAN_STAND ? humanDefaults(seqs, sounds) : null) ??
            (captured ? { animations: {}, sounds: {} } : null);
        if (!looks) {
            // Not written: an NPC that fights without moving would be worse than one that cannot be fought yet
            report.noAnimations.push(key);
            return null;
        }
        const prune = <T extends Record<string, unknown>>(object: T): T =>
            Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as T;
        const attributes = (row.attribute ?? []).map(attribute => attribute.toLowerCase());
        const aggressive = (row.is_aggressive ?? '').toLowerCase().startsWith('yes');
        const casts = captured?.attacks.some(attack => attack.style === 'magic') ?? false;
        const shoots = captured?.attacks.some(attack => attack.style === 'ranged') ?? false;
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
            offensive_stats: prune({
                speed: row.attack_speed,
                attack: row.attack_bonus,
                strength: row.strength_bonus,
                // Those of the ways it attacks, and only where it has any
                magic: casts ? row.magic_attack_bonus || undefined : undefined,
                magic_strength: casts ? row.magic_damage_bonus || undefined : undefined,
                ranged: shoots ? row.range_attack_bonus || undefined : undefined,
                ranged_strength: shoots ? row.range_strength_bonus || undefined : undefined,
            }),
            defensive_stats: prune({
                stab: row.stab_defence_bonus,
                slash: row.slash_defence_bonus,
                crush: row.crush_defence_bonus,
                magic: row.magic_defence_bonus,
                ranged: row.range_defence_bonus,
            }),
            animations: captured
                ? prune({
                      ...looks.animations,
                      attack: undefined,
                      defend: captured.defend ?? looks.animations.defend,
                      death: captured.death ?? looks.animations.death,
                  })
                : Object.keys(looks.animations).length
                  ? looks.animations
                  : undefined,
            combat: prune({
                type: captured ? captured.attacks[0].style : 'melee',
                attack_type: captured ? captured.attacks[0].attack_type : MELEE[meleeStyles[0]],
                ignores_tolerance: captured?.ignores_tolerance,
                attack_range: captured ? Math.max(...captured.attacks.map(attack => attack.attack_range ?? 1)) : identity?.reach,
                attacks: captured?.attacks.map(({ style, weight, ...attack }) =>
                    // The wiki's max hit for its style, over a spell's own where it gives one (a low dark wizard's
                    // Water Strike hits up to 2)
                    prune({
                        type: style,
                        ...attack,
                        max_from: undefined,
                        weight: weight ?? 1,
                        // A curse does no damage: its spell lowers a stat, and a max hit would roll hidden damage
                        max_hit: curseSpell(attack.spell) ? undefined : maxHitFor(row, attack.max_from ?? style),
                    }),
                ),
                aggressive: aggressive ? true : undefined,
                aggression_radius: aggressive ? (captured?.aggression_radius ?? cache.size ?? 1) : undefined,
                demon: attributes.includes('demon') ? true : undefined,
                undead: attributes.includes('undead') ? true : undefined,
                sounds: captured?.sounds
                    ? { ...looks.sounds, ...captured.sounds }
                    : Object.keys(looks.sounds).length
                      ? looks.sounds
                      : undefined,
                ...captured?.traits,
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
            const id = npcIds[key];
            if (id !== undefined && BLOCK_WALK_NONE[id] && entry.block_walk === undefined) {
                if (entry.cache && (entry.cache as { name?: string }).name !== BLOCK_WALK_NONE[id]) {
                    throw new Error(`${key} (${id}) is not ${BLOCK_WALK_NONE[id]}`);
                }
                entry.block_walk = 'none';
                report.blockWalkNone.push(key);
                changed = true;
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
    const [npcs377, npcsOsrs, sequences] = [arg('npcs377'), arg('npcs-osrs'), arg('sequences')];
    if (!wiki || !source || !soundNames) {
        process.stderr.write(
            'Usage: npcs:combat-osrs -- --wiki <snapshot.json> [--fetch] --2004scape <Server/data/src> --sounds <2327-sound.txt> [--npcs377 <npc.pack> --npcs-osrs <2327-npc.txt> --sequences <2327-seq.txt>] [--ranged <table.tsv>] [--write] [--hand]\n',
        );
        process.exit(1);
    }
    void (async () => {
        if (process.argv.includes('--fetch') || !existsSync(wiki)) {
            writeFileSync(wiki, `${JSON.stringify(await fetchMonsters())}\n`);
        }
        const rows = JSON.parse(readFileSync(wiki, 'utf8')) as MonsterRow[];
        const ranged = arg('ranged');
        const monsters = ranged ? withRangedDefence(rows, readFileSync(ranged, 'utf8')) : rows;
        const report = importOsrsCombat(
            {
                source,
                soundNames,
                npcsDir: 'data/config/npcs',
                npcRegistry: 'data/config/npc-registry.json',
                identity: npcs377 && npcsOsrs && sequences ? { npcs377, npcsOsrs, sequences } : undefined,
            },
            monsters,
            { write: process.argv.includes('--write'), hand: process.argv.includes('--hand') },
        );
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })();
}
