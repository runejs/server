import { findItem } from '@engine/config/config-handler';
import type { ItemDetails, WeaponStyle } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import { selectedStyle } from './attack-styles';

/**
 * Ticks between swings when the wielded weapon does not say, which is also the unarmed speed.
 */
export const DEFAULT_WEAPON_SPEED = 4;

/**
 * How far a weapon reaches when it does not say: the tile beside the target.
 */
export const DEFAULT_ATTACK_RANGE = 1;

/**
 * The weapon styles that shoot rather than strike: bows and crossbows from the quiver, darts, knives and
 * javelins by throwing themselves.
 */
const RANGED_STYLES: readonly WeaponStyle[] = ['bow', 'crossbow', 'darts'];

/**
 * The styles whose weapon is its own ammunition.
 */
const THROWN_STYLES: readonly WeaponStyle[] = ['darts'];

/**
 * The item the player wields, with everything the config says about it, or null for fists.
 */
export const wieldedWeapon = (player: Player): ItemDetails | null => {
    const wielded = player.getEquippedItem('main_hand');
    return wielded ? (findItem(wielded.itemId) ?? null) : null;
};

export const weaponSpeedOf = (player: Player): number =>
    wieldedWeapon(player)?.equipmentData?.offensiveBonuses?.speed || DEFAULT_WEAPON_SPEED;

/**
 * How far the player's weapon reaches in their selected style: the weapon's range, and two tiles more on
 * longrange.
 */
export const attackRangeOf = (player: Player): number => {
    const range = wieldedWeapon(player)?.equipmentData?.weaponInfo?.attack_range ?? DEFAULT_ATTACK_RANGE;
    return selectedStyle(player).style.stance === 'longrange' ? range + 2 : range;
};

export const isRangedWeapon = (weapon: ItemDetails | null): boolean => {
    const style = weapon?.equipmentData?.weaponInfo?.style;
    return style !== undefined && RANGED_STYLES.includes(style);
};

export const isThrownWeapon = (weapon: ItemDetails | null): boolean => {
    const style = weapon?.equipmentData?.weaponInfo?.style;
    return style !== undefined && THROWN_STYLES.includes(style);
};
