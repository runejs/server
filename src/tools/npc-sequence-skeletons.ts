import { readFileSync } from 'fs';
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

if (require.main === module) {
    const skeletons = new Skeletons(Js5Store.open(process.argv[2] ?? 'cache'));
    const mismatches = findMismatches(join('data', 'config', 'npcs'), skeletons);
    process.stdout.write(`${JSON.stringify(mismatches, null, 2)}\n`);
}
