import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Points } from './points';

/**
 * The Pizazz Progress Hat: "There are three stages - dull, energised and full" (Jagex's manual, article 2334, 9 December 2006).
 *
 * UNVERIFIED (MTA-4): where one stage turns into the next. The OSRS wiki has 300 and 600 points of every kind, undated; the one recording
 * of the arena has the hat dull with none of one kind, which agrees. A film of 2006-07 of a hat changing, with its points, would settle it.
 */
export const HATS = ['rs:progress_hat', 'rs:progress_hat:6886', 'rs:progress_hat:6887'];
const ENERGISED_FROM = 300;
const FULL_FROM = 600;

const HEAD = equipmentIndex('head');

export const hatFor = (points: Readonly<Points>): string => {
    const least = Math.min(...Object.values(points));
    return HATS[least >= FULL_FROM ? 2 : least >= ENERGISED_FROM ? 1 : 0];
};

export const isHat = (itemId: number): boolean => HATS.some(hat => gameId(hat) === itemId);

/** Whether they have a hat with them, worn or carried, as each room asks (2334). */
export const hasHat = (player: Player): boolean => HATS.some(hat => player.hasItemOnPerson(hat));

/** Whether they have one anywhere at all. */
export const ownsHat = (player: Player): boolean => hasHat(player) || HATS.some(hat => player.bank.has(hat));

/** Has their hat show what it holds, wherever it is: worn, carried or in the bank. */
export const refreshHat = (player: Player, points: Readonly<Points>): void => {
    const right = gameId(hatFor(points));
    const wrong = HATS.map(gameId).filter(id => id !== right);
    for (const container of [player.inventory, player.bank]) {
        container.items.forEach((item, slot) => {
            if (item && wrong.includes(item.itemId)) {
                container.set(slot, { ...item, itemId: right });
            }
        });
    }
    const worn = player.equipment.items[HEAD];
    if (worn && wrong.includes(worn.itemId)) {
        player.equipment.set(HEAD, { itemId: right, amount: 1 });
        player.equipmentChanged();
    }
};
