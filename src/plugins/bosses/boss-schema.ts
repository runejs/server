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
    darkness: DarknessSchema.optional(),
    hazards: z.array(HazardSchema).default([]),
    adds: z.array(AddSchema).default([]),
});

export const BossSchema = z
    .object({
        npc: ConfigKey,
        name: z.string().optional(),
        // Where the boss appears, from the arena's middle
        spawn: z.object({ dx: z.int().min(-8).max(8), dy: z.int().min(-8).max(8) }).default({ dx: 3, dy: 0 }),
        arena: z.object({ radiusChunks: z.int().min(0).max(2).default(1), sealed: z.boolean().default(true) }).default({
            radiusChunks: 1,
            sealed: true,
        }),
        phases: z.array(PhaseSchema).min(1),
        defeated: z.string().max(80).optional(),
    })
    .refine(boss => boss.phases[0].from === 100, { message: 'the first phase must be from 100' })
    .refine(boss => boss.phases.every((phase, i) => i === 0 || phase.from < boss.phases[i - 1].from), {
        message: 'phases must be in falling order of hitpoints',
    });

export type BossDefinition = z.infer<typeof BossSchema>;
export type Hazard = z.infer<typeof HazardSchema>;
export type Phase = z.infer<typeof PhaseSchema>;
