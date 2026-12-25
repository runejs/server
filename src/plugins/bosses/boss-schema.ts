import { SongKeySchema } from '@engine/config/song-registry';
import { MoreChunks } from '@engine/world/actor/player/cutscene/schema';
import { z } from 'zod';

/**
 * A boss is data: which NPC it is, the arena it is fought in, and what happens as its hitpoints fall. A quest names
 * a boss by its id (`boss:<name>`); the fight runner (`startBossFight`) plays it. Game masters can name any boss in
 * `data/config/bosses`, and write new ones in this shape.
 */

const ConfigKey = z.string().regex(/^rs:[A-Za-z0-9_:]+$/, 'a config key such as rs:black_knight');

/**
 * A telegraphed hazard: a warning graphic on some tiles, then, `warning` ticks later, the impact graphic and damage
 * to a player still standing on one of them. `target` picks the tiles: the player's own tile, the player's tile
 * and the ring around it, or tiles anywhere in the arena.
 */
export const HazardSchema = z.object({
    warnGraphic: z.int().nonnegative(),
    impactGraphic: z.int().nonnegative(),
    target: z.enum(['player', 'around-player', 'arena']),
    tiles: z.int().min(1).max(20).default(1),
    every: z.int().min(2),
    warning: z.int().min(1).max(10).default(2),
    damage: z.tuple([z.int().nonnegative(), z.int().nonnegative()]),
    message: z.string().optional(),
});

/**
 * Darkness over the game view while a phase lasts, 0 to 4, lessened by one level for each item in `lessenedBy`
 * that the player carries (a lit candle).
 */
export const DarknessSchema = z.object({
    level: z.int().min(0).max(4),
    lessenedBy: z.array(ConfigKey).default([]),
});

/**
 * A special attack: one of the boss's turns, every `every`th of its attacks in a phase, made something other than
 * its swing. It may shout, animate, show a graphic on the boss, throw a projectile and show a graphic on the target,
 * and it lands its damage whatever the target's defences. A slam marks the tiles around the boss first and
 * hits a target still within `radius` of it when it lands.
 */
export const SpecialSchema = z.object({
    every: z.int().min(2).max(20),
    shout: z.string().max(80).optional(),
    animation: z.int().nonnegative().optional(),
    graphic: z.int().nonnegative().optional(),
    projectile: z.int().nonnegative().optional(),
    targetGraphic: z.int().nonnegative().optional(),
    damage: z.tuple([z.int().nonnegative(), z.int().nonnegative()]),
    slam: z
        .object({ radius: z.int().min(1).max(4), warnGraphic: z.int().nonnegative(), warning: z.int().min(1).max(5).default(2) })
        .optional(),
    // Ticks until the boss's next attack, when the special is slower or faster than its swing
    speed: z.int().min(1).max(12).optional(),
});

export const AddSchema = z.object({
    npc: ConfigKey,
    count: z.int().min(1).max(6).default(1),
});

/**
 * What changes when the boss's hitpoints fall to `from` percent of its maximum or below. The first phase is from
 * 100 and starts the fight.
 */
export const PhaseSchema = z.object({
    from: z.int().min(1).max(100),
    shout: z.string().max(80).optional(),
    // The boss becomes this NPC config for the phase: its stats, its style, its looks
    as: ConfigKey.optional(),
    // What hitpoints it carries into the new form: the same share of its full hitpoints, or the same number
    keepHitpoints: z.enum(['ratio', 'absolute']).default('ratio'),
    specials: z.array(SpecialSchema).default([]),
    darkness: DarknessSchema.optional(),
    hazards: z.array(HazardSchema).default([]),
    adds: z.array(AddSchema).default([]),
    // The phase's own song, in place of the one playing
    music: SongKeySchema.optional(),
});

export const BossSchema = z
    .object({
        npc: ConfigKey,
        name: z.string().optional(),
        // Where the boss appears, from the arena's middle
        spawn: z.object({ dx: z.int().min(-8).max(8), dy: z.int().min(-8).max(8) }).default({ dx: 3, dy: 0 }),
        arena: z
            .object({
                radiusChunks: z.int().min(0).max(2).default(1),
                // More chunks on some sides
                more: MoreChunks.optional(),
                // The place ends at the arena's edge and above so many floors: nothing is seen beyond, where the game's own copy is known to end
                cut: z.int().min(1).max(4).optional(),
                sealed: z.boolean().default(true),
                // Held: the player cannot walk, teleport or log out of the arena until the fight is over
                hold: z.boolean().default(true),
            })
            .default({ radiusChunks: 1, sealed: true, hold: true }),
        // A boss that leaves the player alone until struck, strolling no farther than this from where it appeared; none
        // means it is set on the player as the fight starts
        strolls: z.int().min(0).max(8).optional(),
        // What a held player is told when they try to leave
        holdMessage: z.string().max(80).optional(),
        phases: z.array(PhaseSchema).min(1),
        // The NPC that keeps what the player loses dying in this fight, until they talk to it; none means a death
        // here costs what `death` says
        keeper: ConfigKey.optional(),
        // What dying here costs without a keeper: nothing (a saga's boss), or what any death costs (a classic quest's
        // fight, as in 2006: items kept and lost as anywhere, the lost ones on the tile in the shared world)
        death: z.enum(['free', 'ordinary']).default('free'),
        defeated: z.string().max(80).optional(),
        // The song that plays through the fight, in place of the area's; the area's comes back when it is over
        music: SongKeySchema.optional(),
        // A jingle as the boss falls, before the area's song comes back
        victoryJingle: SongKeySchema.optional(),
    })
    .refine(boss => boss.phases[0].from === 100, { message: 'the first phase must be from 100' })
    .refine(boss => boss.phases.every((phase, i) => i === 0 || phase.from < boss.phases[i - 1].from), {
        message: 'phases must be in falling order of hitpoints',
    });

export type BossDefinition = z.infer<typeof BossSchema>;
export type Hazard = z.infer<typeof HazardSchema>;
export type Phase = z.infer<typeof PhaseSchema>;
export type Special = z.infer<typeof SpecialSchema>;
