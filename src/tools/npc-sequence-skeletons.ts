import { readFileSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import { Js5Store } from '@engine/cache/js5/store';
import { decodeSequenceFile } from '@engine/cache/sequence-codec';
import { type NpcPresetConfiguration, type NpcServerConfig, mergeRaw, resolveNpcExtends } from '@engine/config/npc-config';
import { walk } from './npc-combat-import';

/**
 * An animation plays only on a model built for its skeleton: a sequence's frames each name a framemap (the first two
 * bytes of every frame file), and a model rigged for another bends wrong, stretched and twisted (the hill giant,
 * remodelled by 2006, given 2004scape's sequences for its old rig). This reads every NPC config's combat sequences
 * (attack, block, death, and each attack's own) against the framemap of the NPC's own stand animation in our cache.
 */

const SEQUENCE_GROUP = 12;
// The breath dragonfire.ts plays for a dragon whose config names none
const CHROMATIC_BREATH = 84;
const FRAMES_INDEX = 0;

export class Skeletons {
    private readonly sequences: Map<number, Buffer>;
    private readonly cache = new Map<number, number | null>();

    public constructor(private readonly store: Js5Store) {
        this.sequences = store.groupFiles(2, SEQUENCE_GROUP);
    }

    /** The framemap a sequence's frames are built on, or null for a sequence we lack or one with no frames. */
    public of(sequence: number): number | null {
        if (!this.cache.has(sequence)) {
            this.cache.set(sequence, this.read(sequence));
        }
        return this.cache.get(sequence)!;
    }

    /** Every sequence id the cache has. */
    public ids(): number[] {
        return [...this.sequences.keys()];
    }

    private read(sequence: number): number | null {
        const file = this.sequences.get(sequence);
        if (!file) return null;
        const first = decodeSequenceFile(sequence, file, '435').frames?.[0]?.frame;
        if (first === undefined) return null;
        const frame = this.store.groupFiles(FRAMES_INDEX, Math.floor(first / 65536)).get(first % 65536);
        return frame && frame.length >= 2 ? frame.readUInt16BE(0) : null;
    }
}

export interface SkeletonMismatch {
    key: string;
    file: string;
    stand: number;
    framemap: number;
    // Each wrong sequence, where it is used, and its framemap
    wrong: { where: string; sequence: number; framemap: number | null }[];
}

/** An NPC's combat sequences, by where its config names them. */
export const combatSequences = (config: NpcServerConfig): { where: string; sequence: number }[] => {
    const found: { where: string; sequence: number }[] = [];
    const animations = (config.animations ?? {}) as Record<string, unknown>;
    for (const where of ['attack', 'defend', 'death']) {
        const value = animations[where];
        for (const sequence of Array.isArray(value) ? value : [value]) {
            if (typeof sequence === 'number') found.push({ where, sequence });
        }
    }
    (config.combat?.attacks ?? []).forEach((attack, index) => {
        if (typeof attack.animation === 'number') found.push({ where: `attacks[${index}]`, sequence: attack.animation });
    });
    // A dragon's breaths: its own, or the chromatic dragons' 84 when it names none
    const dragonfire = config.combat?.dragonfire;
    if (dragonfire) {
        found.push({ where: 'dragonfire', sequence: dragonfire.animation ?? CHROMATIC_BREATH });
        if (dragonfire.far_breath) found.push({ where: 'far breath', sequence: dragonfire.far_breath.animation ?? CHROMATIC_BREATH });
    }
    return found;
};

/**
 * Every NPC (and variation) whose combat sequences are not built on its stand animation's framemap.
 */
export const findMismatches = (npcsDir: string, skeletons: Skeletons): SkeletonMismatch[] => {
    const files = walk(npcsDir, '.json').map(file => ({
        file,
        entries: JSON.parse(readFileSync(file, 'utf8')) as Record<string, NpcServerConfig>,
    }));
    const presets: NpcPresetConfiguration = {};
    for (const { entries } of files) Object.assign(presets, (entries as unknown as { presets?: NpcPresetConfiguration }).presets ?? {});
    const mismatches: SkeletonMismatch[] = [];
    for (const { file, entries } of files) {
        for (const [key, entry] of Object.entries(entries)) {
            if (key === 'presets' || !entry) continue;
            const candidates: [string, NpcServerConfig][] = [
                [key, entry],
                ...((entry.variations ?? []) as (NpcServerConfig & { suffix: string })[]).map(
                    variation => [`${key}:${variation.suffix}`, mergeRaw(entry, variation)] as [string, NpcServerConfig],
                ),
            ];
            for (const [name, raw] of candidates) {
                const config = resolveNpcExtends(raw, presets);
                const stand = (config as { cache?: { animations?: { stand?: number } } }).cache?.animations?.stand;
                if (typeof stand !== 'number') continue;
                const framemap = skeletons.of(stand);
                if (framemap === null) continue;
                const wrong = combatSequences(config)
                    .map(({ where, sequence }) => ({ where, sequence, framemap: skeletons.of(sequence) }))
                    .filter(each => each.framemap !== framemap);
                if (wrong.length) mismatches.push({ key: name, file: relative(npcsDir, file), stand, framemap, wrong });
            }
        }
    }
    return mismatches;
};

/**
 * The sequences an NPC standing with this animation fights with, on its own skeleton: rune-js-research's answers
 * (research/NPC-SEQUENCE-SKELETONS-ANSWERS.md), from Jagex's names where the id is unchanged and the name fits, OSRS
 * recordings, 2009scape's configs (community) and the frames themselves. An unset field is left as it is (the
 * scorpions' attack and block were right; a duck has no block on its rig).
 */
export interface SkeletonPicks {
    attack?: number;
    defend?: number;
    death?: number;
    // A dragon's breaths, at melee range and from afar
    breath?: number;
    farBreath?: number;
    source: string;
}

export const PICKS: Record<number, SkeletonPicks> = {
    // Rats (framemap 326): mouse_attack/defend/death, the names fitting and 2009scape agreeing
    2704: { attack: 2705, defend: 2706, death: 2707, source: "Jagex's names, 2009scape, the frames" },
    // Scorpions (333): 248 holds its last frame (20,000 cycles), so it is the death, not the attack it was written as;
    // of the rig's other two (244 walks, 245 stands), 247 is the block and 246, by elimination, the attack. The names on
    // 244-248 are reused (an inference from the frames)
    245: { attack: 246, death: 248, source: 'the frames (248 holds its last frame); the attack by elimination' },
    // The dwarf rig (297): the guard standing on it
    101: { attack: 99, defend: 100, death: 102, source: "Jagex's names, 2009scape" },
    // Ducks (296): the rig's only other two sequences, 9 holding its last frame; no block exists on it
    7: { attack: 8, death: 9, source: 'the frames, by elimination (an inference); no block on the rig' },
    // Giant bats and Death Wing (1153)
    4914: { attack: 4915, defend: 4916, death: 4917, source: "Jagex's names (bat_rework), 2009scape" },
    // Giant and dungeon rats (1152)
    4932: { attack: 4933, defend: 4934, death: 4935, source: "Jagex's names (giant_rat_update), 2009scape" },
    // Grizzly and black bears, the witch's experiment's third form (1151): the adult set
    4919: { attack: 4925, defend: 4927, death: 4929, source: "Jagex's names (bear_rework), 2009scape" },
    // The giants, all on 1081, each by its stand: hill (basic), moss, fire (the swordless ready), ice
    4650: { attack: 4652, defend: 4651, death: 4653, source: "Jagex's names (giant_update_basic), 2009scape" },
    4656: { attack: 4658, defend: 4657, death: 4659, source: "Jagex's names (giant_update_moss), OSRS recordings (4658, 4657)" },
    4662: { attack: 4666, defend: 4664, death: 4668, source: "Jagex's names (giant_update_fire), 2009scape" },
    4670: { attack: 4672, defend: 4671, death: 4673, source: "Jagex's names (giant_update_ice), 2009scape" },
    // The human rig (0): skeletons modelled on it (459, 750 and their kind) were given the skeleton rig's sequences.
    // Seen in the client, they hold nothing, so the unarmed human set (research's suggestion for empty hands). Only an
    // NPC on this stand whose sequences are on another rig is changed
    808: { attack: 422, defend: 424, death: 836, source: 'seen empty-handed in the client: the unarmed human set' },
    // The metal dragons (290), from their frames: the claw (the rig's one melee sequence, for every bite), the
    // out-and-back block, the death holding its last frame, and the two head-and-neck sequences as the breaths: 4640
    // rears with the neck (close), 4682 spreads the wings and was added later (far). Which breath is which is a weak
    // inference
    4639: {
        attack: 4636,
        defend: 4637,
        death: 4641,
        breath: 4640,
        farBreath: 4682,
        source: 'the frames (decoded), an inference for the breaths',
    },
};

/**
 * Writes each mismatched NPC's picks onto its own entry or variation (laid over any preset, as configs merge), for
 * whichever of its sequences are on the wrong skeleton. Returns what it wrote and what it could not.
 */
export const fixMismatches = (npcsDir: string, mismatches: SkeletonMismatch[], write: boolean): { fixed: string[]; unpicked: string[] } => {
    const fixed: string[] = [];
    const unpicked: string[] = [];
    const byFile = new Map<string, SkeletonMismatch[]>();
    for (const mismatch of mismatches) byFile.set(mismatch.file, [...(byFile.get(mismatch.file) ?? []), mismatch]);
    for (const [file, rows] of byFile) {
        const path = join(npcsDir, file);
        const entries = JSON.parse(readFileSync(path, 'utf8')) as Record<string, Record<string, unknown>>;
        for (const row of rows) {
            const picks = PICKS[row.stand];
            const [base, suffix] =
                row.key.includes(':') && !(row.key in entries)
                    ? [row.key.slice(0, row.key.lastIndexOf(':')), row.key.slice(row.key.lastIndexOf(':') + 1)]
                    : [row.key, undefined];
            const entry = entries[base];
            const target =
                suffix === undefined
                    ? entry
                    : ((entry?.variations as Record<string, unknown>[] | undefined) ?? []).find(v => String(v.suffix) === suffix);
            if (!picks || !target) {
                unpicked.push(`${row.key} (stand ${row.stand}, framemap ${row.framemap})`);
                continue;
            }
            const animations = { ...((target.animations as Record<string, unknown> | undefined) ?? {}) };
            const combat = { ...((target.combat as Record<string, unknown> | undefined) ?? {}) };
            let missing = false;
            for (const { where } of row.wrong) {
                const attackIndex = /^attacks\[(\d+)\]$/.exec(where);
                if (where === 'attack' || where === 'defend' || where === 'death') {
                    const pick = picks[where];
                    if (pick === undefined) missing = true;
                    else animations[where] = pick;
                } else if (attackIndex) {
                    if (picks.attack === undefined) missing = true;
                    else {
                        // The entry's own list, or its preset's as it resolves, with this attack's animation replaced
                        const attacks = ((combat.attacks as Record<string, unknown>[] | undefined) ?? []).map(attack => ({ ...attack }));
                        if (attacks[Number(attackIndex[1])]) attacks[Number(attackIndex[1])].animation = picks.attack;
                        else missing = true;
                        combat.attacks = attacks;
                    }
                } else if (where === 'dragonfire' || where === 'far breath') {
                    const pick = where === 'dragonfire' ? picks.breath : picks.farBreath;
                    if (pick === undefined) missing = true;
                    else {
                        const dragonfire = { ...((combat.dragonfire as Record<string, unknown> | undefined) ?? {}) };
                        if (where === 'dragonfire') dragonfire.animation = pick;
                        else
                            dragonfire.far_breath = {
                                ...((dragonfire.far_breath as Record<string, unknown> | undefined) ?? {}),
                                animation: pick,
                            };
                        combat.dragonfire = dragonfire;
                    }
                }
            }
            if (missing) {
                unpicked.push(`${row.key} (stand ${row.stand}: ${row.wrong.map(w => w.where).join(', ')})`);
                continue;
            }
            target.animations = animations;
            if (Object.keys(combat).length) target.combat = combat;
            fixed.push(row.key);
        }
        if (write) writeFileSync(path, `${JSON.stringify(entries, null, 4)}\n`);
    }
    return { fixed, unpicked };
};

if (require.main === module) {
    const skeletons = new Skeletons(Js5Store.open('cache'));
    const npcsDir = join('data', 'config', 'npcs');
    const mismatches = findMismatches(npcsDir, skeletons);
    if (process.argv.includes('--fix')) {
        process.stdout.write(`${JSON.stringify(fixMismatches(npcsDir, mismatches, process.argv.includes('--write')), null, 2)}\n`);
    } else {
        process.stdout.write(`${JSON.stringify(mismatches, null, 2)}\n`);
    }
}
