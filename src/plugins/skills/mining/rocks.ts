import type { IHarvestable } from '@engine/world/config/harvestable-object';

/**
 * Rocks the mining plugin knows beyond the engine's ore table, with what those do differently: a stat roll of their
 * own (2004scape's `rock_successchance`, out of 256 by `stat_random`), their own line, never depleting, no rare gems,
 * and a better yield from a level.
 */
export interface Rock extends IHarvestable {
    odds: [number, number];
    message?: string;
    permanent?: boolean;
    noGems?: boolean;
    /** From this Mining level, this item instead. */
    better?: { level: number; items: string };
}

/**
 * The Rune Essence rock of the essence mine (2004scape's `rune_essence_table`): every swing yields, it never runs out,
 * no gems. From level 30 it gives pure essence, as OSRS has it on a members' world (pure essence is in the 435 cache;
 * the server has no free world).
 */
export const ESSENCE_ROCK: Rock = {
    objects: new Map([[2491, 2491]]),
    items: 'rs:rune_essence',
    better: { level: 30, items: 'rs:pure_essence' },
    level: 1,
    experience: 5,
    respawnLow: 0,
    respawnHigh: 0,
    baseChance: 0,
    break: 0,
    odds: [256, 256],
    message: 'You manage to mine an unbound rune stone.',
    permanent: true,
    noGems: true,
};

/**
 * Blurite, under Asgarnia, for The Knight's Sword (2004scape's `blurite_rock`, whose odds it marks as a guess from
 * limestone's): level 10, 17.5 experience, empties to plain rock (452) for 80 ticks.
 */
export const BLURITE_ROCK: Rock = {
    objects: new Map([[2110, 452]]),
    items: 'rs:blurite_ore',
    level: 10,
    experience: 17.5,
    respawnLow: 80,
    respawnHigh: 80,
    baseChance: 0,
    break: 100,
    odds: [95, 350],
};

const rocks: Rock[] = [ESSENCE_ROCK, BLURITE_ROCK];

export const pluginRockFor = (objectId: number): Rock | undefined => rocks.find(rock => rock.objects.has(objectId));

export const pluginRockIds = (): number[] => [...new Set(rocks.flatMap(rock => [...rock.objects.keys()]))];
