import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';

/**
 * The 435's pickaxes. Levels and animations are Lost City 377's (`pickaxe_checker.rs2`, the `levelrequire` and
 * `mining_animation` params in `_unpack/377/all.obj`); the animations are Jagex's `human_mining_<metal>_pickaxe`
 * (gamevals 2327-seq). No black, dragon or later pickaxe exists in the 435 cache.
 *
 * A pickaxe sets only how often the game rolls for ore, never the odds of a roll (OSRS wiki "Pickaxe", "Ticks between
 * rolls"; Mod Ash on the 2023 "Mining" page: "your pickaxe affects how often that happens"). Lost City keeps the same
 * pace as a `mining_rate` one lower (7 to 2), the ticks it waits after the tick that resets the clock.
 */
export interface Pickaxe {
    itemId: number;
    /** Mining level needed to use it. */
    level: number;
    animation: number;
    /** Ticks from one roll to the next: bronze 8 down to rune 3. */
    ticksPerRoll: number;
}

/** Best first: the first the player has and can use is the one they mine with. */
export const PICKAXES: readonly Pickaxe[] = [
    { itemId: gameId('rs:rune_pickaxe'), level: 41, animation: 624, ticksPerRoll: 3 },
    { itemId: gameId('rs:adamant_pickaxe'), level: 31, animation: 628, ticksPerRoll: 4 },
    { itemId: gameId('rs:mithril_pickaxe'), level: 21, animation: 629, ticksPerRoll: 5 },
    { itemId: gameId('rs:steel_pickaxe'), level: 6, animation: 627, ticksPerRoll: 6 },
    { itemId: gameId('rs:iron_pickaxe'), level: 1, animation: 626, ticksPerRoll: 7 },
    { itemId: gameId('rs:bronze_pickaxe'), level: 1, animation: 625, ticksPerRoll: 8 },
];

/**
 * The best pickaxe the player has the Mining level for, wielded or in the inventory (Lost City's `pickaxe_checker`
 * looks at the weapon slot and the inventory for each pickaxe from rune down), or null.
 */
export const bestPickaxe = (player: Player): Pickaxe | null => {
    const level = player.skills.getLevel(Skill.MINING);
    const wielded = player.getEquippedItem('main_hand')?.itemId;
    return PICKAXES.find(pickaxe => level >= pickaxe.level && (wielded === pickaxe.itemId || player.inventory.has(pickaxe.itemId))) ?? null;
};
