import { randomBetween } from '@engine/util/rng';
import { statRandom } from '@engine/world/skill-util/stat-random';
import type { Rock } from './rocks';

/**
 * The rolls of a mining swing, after Lost City 377's `mining.rs2`. Every roll goes through the seeded source so a scene
 * replays.
 */

/** `stat_random` reads the current level, capped at 99 (Lost City's `STAT_RANDOM`). */
const rollLevel = (level: number): number => Math.min(level, 99);

/** One roll for ore at this Mining level: the rock's `stat_random` odds. The pickaxe plays no part in it. */
export const rollOre = (rock: Pick<Rock, 'odds'>, level: number): boolean => statRandom(rollLevel(level), rock.odds[0], rock.odds[1]);

/** The gem rock's odds, tripled by a charged amulet of glory on a members' world (`get_ore_gem_rock`). */
export const gemRockOdds = (rock: Rock, chargedGlory: boolean): [number, number] =>
    chargedGlory ? [rock.odds[0] * 3, rock.odds[1] * 3] : [rock.odds[0], rock.odds[1]];

export const rollGemRock = (rock: Rock, level: number, chargedGlory: boolean): boolean => {
    const [low, high] = gemRockOdds(rock, chargedGlory);
    return statRandom(rollLevel(level), low, high);
};

/**
 * Before each ore roll on an ordinary rock, one chance in 256 of a gem roll instead, one in 86 with a charged amulet of
 * glory on a members' world (Lost City's `get_ore_normal`; the 2023 OSRS "Mining" page, Mod Ash: "It adds a gem roll
 * before each ore roll, and if you receive a gem you don't get the ore roll", "1 / 86 rather than 1/256").
 */
export const GEM_ROLL = { plain: 256, glory: 86 } as const;

export const rollForGem = (chargedGlory: boolean): boolean => randomBetween(0, (chargedGlory ? GEM_ROLL.glory : GEM_ROLL.plain) - 1) === 1;

/**
 * Which gem the gem roll gives, out of 128 (Lost City's `mining_gem_table`): diamond 2, ruby 8, emerald 16, sapphire 32,
 * and nothing for the other 70, when the swing gives neither gem nor ore. NEEDS-SOURCE (NS-MN-6): OSRS names the
 * four gems but gives no split, so Lost City's, with its 70 empty slots, stands until one is found.
 */
export const MINING_GEMS: ReadonlyArray<{ below: number; item: string; message: string }> = [
    { below: 2, item: 'rs:uncut_diamond', message: 'You just found a Diamond!' },
    { below: 10, item: 'rs:uncut_ruby', message: 'You just found a Ruby!' },
    { below: 26, item: 'rs:uncut_emerald', message: 'You just found an Emerald!' },
    { below: 58, item: 'rs:uncut_sapphire', message: 'You just found a Sapphire!' },
];

export const miningGemFor = (roll: number): (typeof MINING_GEMS)[number] | null => MINING_GEMS.find(gem => roll < gem.below) ?? null;

export const rollMiningGem = (): (typeof MINING_GEMS)[number] | null => miningGemFor(randomBetween(0, 127));

/**
 * The gem rock's table, out of 128 (Lost City's `gem_rock_table`, the OSRS "Gem rocks" page alike), with the line
 * each gem brings: OSRS's wording ("a piece of Jade", 35 times in the Grid Master recordings), where Lost City's
 * "a/an <cut gem name>" would say "a Jade".
 */
export const GEM_ROCK_GEMS: ReadonlyArray<{ weight: number; item: string; message: string }> = [
    { weight: 60, item: 'rs:uncut_opal', message: 'You just mined an Opal!' },
    { weight: 30, item: 'rs:uncut_jade', message: 'You just mined a piece of Jade!' },
    { weight: 15, item: 'rs:uncut_red_topaz', message: 'You just mined a Red Topaz!' },
    { weight: 9, item: 'rs:uncut_sapphire', message: 'You just mined a Sapphire!' },
    { weight: 5, item: 'rs:uncut_emerald', message: 'You just mined an Emerald!' },
    { weight: 5, item: 'rs:uncut_ruby', message: 'You just mined a Ruby!' },
    { weight: 4, item: 'rs:uncut_diamond', message: 'You just mined a Diamond!' },
];

export const gemRockGemFor = (roll: number): (typeof GEM_ROCK_GEMS)[number] => {
    let left = roll;
    for (const gem of GEM_ROCK_GEMS) {
        if (left < gem.weight) {
            return gem;
        }
        left -= gem.weight;
    }
    throw new Error(`Gem rock roll ${roll} is outside the table`);
};

export const rollGemRockGem = (): (typeof GEM_ROCK_GEMS)[number] => gemRockGemFor(randomBetween(0, 127));
