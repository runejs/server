import { findItem } from '@engine/config/config-handler';
import { type ItemDetails, equipmentIndex, getEquipmentSlot } from '@engine/config/item-config';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';
import { isThrownWeapon } from './weapons';

/**
 * How many ticks a spent arrow lies where it struck before it is gone.
 */
const SPENT_AMMUNITION_TICKS = 200;

/**
 * One arrow in five breaks; the rest fall where they struck, for the archer to pick up.
 */
const BREAK_CHANCE = 1 / 5;

/**
 * The projectile graphics of the plain arrow, for ammunition whose config names none.
 */
const PLAIN_ARROW_PROJECTILE = { launch: 19, travel: 10 };

export interface Projectile {
    /** Over whoever shoots or throws; none for some, as the obsidian ring. */
    launch?: number;
    travel: number;
}

/**
 * The ogre bows' arrows: they fire the brutal ones "Bronze to Rune" at level 30 (Jagex's manual, article 1970, November 2006), where Lost City 377 has
 * every arrow held against its bow.
 */
const ANY_METAL_FROM_ITS_BOW = 'ogre_arrows';

/** Whether the ammunition is of a kind the weapon fires, whatever levels either takes. */
export const firesFrom = (weapon: ItemDetails, ammunition: ItemDetails): boolean =>
    [weapon.equipmentData?.weaponInfo?.ammunition ?? []].flat().some(kind => ammunition.groups.includes(kind) || ammunition.key === kind);

/**
 * What the wielded weapon fires: a thrown weapon is its own ammunition; a bow fires what is in the quiver, when
 * that is what it fires and the bow can fire it. Otherwise the player is told why, and null comes back.
 */
export const ammunitionFor = (player: Player, weapon: ItemDetails): ItemDetails | null => {
    if (isThrownWeapon(weapon)) {
        return weapon;
    }
    const quiver = player.getEquippedItem('quiver');
    const ammunition = quiver ? findItem(quiver.itemId) : null;
    if (!quiver || !ammunition) {
        player.sendMessage('There is no ammo left in your quiver.');
        return null;
    }
    if (!firesFrom(weapon, ammunition)) {
        player.sendMessage("You can't use that ammo with your bow.");
        return null;
    }
    const arrowLevel = ammunition.equipmentData?.requirements?.skills?.ranged ?? 1;
    const bowLevel = weapon.equipmentData?.requirements?.skills?.ranged ?? 1;
    if (arrowLevel > bowLevel && !ammunition.groups.includes(ANY_METAL_FROM_ITS_BOW)) {
        player.sendMessage("Your bow isn't powerful enough for those arrows.");
        return null;
    }
    return ammunition;
};

export const projectileOf = (ammunition: ItemDetails): Projectile =>
    (ammunition.metadata?.projectile as Projectile | undefined) ?? PLAIN_ARROW_PROJECTILE;

/**
 * Takes one of the ammunition as it is fired, from the quiver or from the hand that threw it, and says how
 * many are left.
 */
export const spendAmmunition = (player: Player, ammunition: ItemDetails): number => {
    const slot = equipmentIndex(isThrownWeapon(ammunition) ? 'main_hand' : 'quiver');
    const held = player.equipment.items[slot];
    if (!held || held.itemId !== ammunition.gameId) {
        return 0;
    }
    const left = held.amount - 1;
    player.equipment.set(slot, left > 0 ? { itemId: held.itemId, amount: left } : null);
    player.equipmentChanged();
    if (left === 0) {
        // The last one gone: content hears the slot emptied, as the combat tab does to show unarmed
        player.equipmentEvent(held.itemId, 'unequip', getEquipmentSlot(slot));
    }
    return left;
};

/** Takes over a spent arrow that did not break: true when it dealt with it, and it does not fall (a duel's go back to the archer). */
export type SpentAmmunitionRule = (player: Player, item: Item) => boolean;

const spentRules = new Map<string, SpentAmmunitionRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setSpentAmmunitionRule = (name: string, rule: SpentAmmunitionRule): void => {
    spentRules.set(name, rule);
};

/**
 * Where the arrow struck, it may fall for the archer to take back; one in five breaks instead.
 */
export const dropSpentAmmunition = (player: Player, ammunition: ItemDetails, where: Position): void => {
    // A bolt rack is gone once fired (the OSRS wiki)
    if (ammunition.metadata?.breaks === 'always' || random() < BREAK_CHANCE) {
        return;
    }
    const spent: Item = { itemId: ammunition.gameId, amount: 1 };
    if ([...spentRules.values()].some(rule => rule(player, spent))) {
        return;
    }
    player.instance.spawnWorldItem(spent, where, { owner: player, expires: SPENT_AMMUNITION_TICKS });
};
