import { findItem, itemFamilies } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import type { Item, ItemData } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';
import { deathLinesOf } from '@plugins/items/item-rules';
import { isPraying } from '../prayer/prayers';

/**
 * How many of a dead player's items stay with them: three, one more under Protect Item, none when skulled.
 */
export const ITEMS_KEPT = 3;

/**
 * How long what a player drops in death lies there.
 */
export const DEATH_DROP_TICKS = 200;

const BONES = 'rs:bones';

interface Stack {
    itemId: number;
    amount: number;
    value: number;
    data?: ItemData;
}

const priceOf = (itemId: number): number => findItem(itemId)?.value ?? 0;

/**
 * Everything the player carries and wears, as stacks with the cache's value of one.
 */
const carried = (player: Player): Stack[] => {
    const stacks: Stack[] = [];
    for (const item of [...player.inventory.items, ...player.equipment.items]) {
        if (item && item.amount > 0) {
            stacks.push({
                itemId: item.itemId,
                amount: item.amount,
                value: priceOf(item.itemId),
                ...(item.data ? { data: item.data } : {}),
            });
        }
    }
    return stacks;
};

/**
 * Splits what the player has into what they keep and what they lose: the priciest units first, one at a time
 * from the priciest stack, until the kept count is spent.
 */
export const divideOnDeath = (stacks: Stack[], keep: number): { kept: Item[]; lost: Item[] } => {
    const kept: Item[] = [];
    const lost: Item[] = [];
    const byValue = [...stacks].sort((a, b) => b.value - a.value);
    let left = keep;
    for (const stack of byValue) {
        const keeping = Math.min(stack.amount, left);
        left -= keeping;
        const data = stack.data ? { data: stack.data } : {};
        if (keeping > 0) {
            kept.push({ itemId: stack.itemId, amount: keeping, ...data });
        }
        if (stack.amount > keeping) {
            lost.push({ itemId: stack.itemId, amount: stack.amount - keeping, ...data });
        }
    }
    return { kept, lost };
};

/**
 * How many units this player keeps, from the prayer and, later, the skull.
 */
export const keptCount = (player: Player, skulled = false): number =>
    (skulled ? 0 : ITEMS_KEPT) + (isPraying(player, 'protect_item') ? 1 : 0);

export interface DeathDropOptions {
    // Skulled: nothing is kept but what Protect Item saves
    skulled?: boolean;
    // A player who sees the drop before anyone else, as a killer does
    owner?: Player;
    // Takes what is lost in place of the ground, and no bones fall
    onLost?: (lost: Item[]) => void;
    // Where what is lost falls: the player's instance unless said
    instance?: WorldInstance;
}

/**
 * The death's drop: everything but the kept units falls where the player died, with a set of bones, for the
 * owner first if there is one and then for anyone; what cannot be traded is not dropped but lost (unless it is among
 * the kept units, which come back in the inventory, worn or not).
 */
export const dropOnDeath = (
    player: Player,
    where: Position,
    { skulled = false, owner, onLost, instance = player.instance }: DeathDropOptions = {},
): { kept: Item[]; lost: Item[] } => {
    const divided = divideOnDeath(carried(player), keptCount(player, skulled));

    player.inventory.clear();
    player.equipment.clear();
    player.equipmentChanged();

    if (onLost) {
        onLost(divided.lost);
    } else {
        divided.lost.flatMap(deathLinesOf).forEach(line => player.sendMessage(line));
        // What falls to the floor leaves the player's hands: a used degrading piece breaks, and broken can be traded
        // and dropped (a keeper who holds what was lost, above, holds it as it was).
        divided.lost = divided.lost.map(item => itemFamilies.dropped(item));
        // What cannot be traded is not dropped but gone, as 2004scape's inv_dropall deletes it
        for (const item of divided.lost.filter(lost => findItem(lost.itemId)?.tradable !== false)) {
            instance.spawnWorldItem(item, where, { expires: DEATH_DROP_TICKS, owner });
        }
        const bones = findItem(BONES);
        if (bones) {
            instance.spawnWorldItem({ itemId: bones.gameId, amount: 1 }, where, { expires: DEATH_DROP_TICKS, owner });
        }
    }
    for (const item of divided.kept) {
        player.inventory.add(item);
    }
    return divided;
};
