import { findItem } from '@engine/config/config-handler';
import { type ItemDetails, equipmentIndex } from '@engine/config/item-config';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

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
    launch: number;
    travel: number;
}

/**
 * The ammunition in the player's quiver, when it is what the wielded weapon fires and the weapon can fire it.
 * Otherwise the player is told why, and null comes back.
 */
export const ammunitionFor = (player: Player, weapon: ItemDetails): ItemDetails | null => {
    const quiver = player.getEquippedItem('quiver');
    const ammunition = quiver ? findItem(quiver.itemId) : null;
    if (!quiver || !ammunition) {
        player.sendMessage('There is no ammo left in your quiver.');
        return null;
    }
    const fires = weapon.equipmentData?.weaponInfo?.ammunition;
    if (!fires || !ammunition.groups.includes(fires)) {
        player.sendMessage("You can't use that ammo with your bow.");
        return null;
    }
    const arrowLevel = ammunition.equipmentData?.requirements?.skills?.ranged ?? 1;
    const bowLevel = weapon.equipmentData?.requirements?.skills?.ranged ?? 1;
    if (arrowLevel > bowLevel) {
        player.sendMessage("Your bow isn't powerful enough for those arrows.");
        return null;
    }
    return ammunition;
};

export const projectileOf = (ammunition: ItemDetails): Projectile => {
    const configured = ammunition.metadata?.projectile as Partial<Projectile> | undefined;
    return {
        launch: configured?.launch ?? PLAIN_ARROW_PROJECTILE.launch,
        travel: configured?.travel ?? PLAIN_ARROW_PROJECTILE.travel,
    };
};

/**
 * Takes one of the ammunition from the quiver as it is fired.
 */
export const spendAmmunition = (player: Player, ammunition: ItemDetails): void => {
    const slot = equipmentIndex('quiver');
    const quiver = player.equipment.items[slot];
    if (!quiver || quiver.itemId !== ammunition.gameId) {
        return;
    }
    player.equipment.set(slot, quiver.amount > 1 ? { itemId: quiver.itemId, amount: quiver.amount - 1 } : null);
    player.equipmentChanged();
};

/**
 * Where the arrow struck, it may fall for the archer to take back; one in five breaks instead.
 */
export const dropSpentAmmunition = (player: Player, ammunition: ItemDetails, where: Position): void => {
    if (random() < BREAK_CHANCE) {
        return;
    }
    player.instance.spawnWorldItem({ itemId: ammunition.gameId, amount: 1 }, where, { owner: player, expires: SPENT_AMMUNITION_TICKS });
};
