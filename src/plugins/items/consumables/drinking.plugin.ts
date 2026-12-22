import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import { hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { drinkAntifire } from '@plugins/combat/core/dragonfire';
import { boostStat, drainCurrentStat, healStat } from '@plugins/combat/core/effects';
import { land } from '@plugins/combat/core/hits';
import { curePoison, poisonOf } from '@plugins/combat/core/poison';
import { type Potion, potionOf, potions } from './potions';

/**
 * The vial a potion's last dose leaves.
 */
const VIAL = 229;
/**
 * 2004scape's `liquid`, matched to the cache by content.
 */
const DRINK_SOUND = 2401;

/** From the drink to the line about the doses left. */
const DOSES_LINE_TICKS = 2;

const dosesLine = (left: number): string => {
    if (left === 0) {
        return 'You have finished your potion.';
    }
    return left === 1 ? 'You have 1 dose of potion left.' : `You have ${left} doses of potion left.`;
};

const apply = async (player: Player, potion: Potion): Promise<void> => {
    for (const [skill, constant, percent] of potion.boost ?? []) {
        boostStat(player, skill, constant, percent);
    }
    for (const [skill, constant, percent] of potion.heal ?? []) {
        healStat(player, skill, constant, percent);
    }
    for (const [skill, constant, percent] of potion.drain ?? []) {
        if (skill === 'hitpoints') {
            // Taken as damage, splat and all, as the game's brew does
            const damage = constant + Math.floor((hitpointsOf(player) * percent) / 100);
            await land(player, { source: null, damage, kind: 'hit', delay: 0 });
        } else {
            drainCurrentStat(player, skill, constant, percent);
        }
    }
    if (potion.antifire) {
        drinkAntifire(player);
    }
    if (potion.energy) {
        player.setRunEnergy(player.runEnergy + potion.energy * 100);
    }
    if (potion.cure_poison !== undefined) {
        // Immunity already longer than this potion's is kept (`min(%poison, -5)`)
        curePoison(player, Math.max(potion.cure_poison, -Math.min(0, poisonOf(player))));
    }
};

/**
 * A dose of a potion: the next stage of the potion (or the vial) takes its slot, the drinking animation and
 * sound play, the effects apply at once, and the line about the doses left follows two ticks later: 1.2 seconds in a film
 * of 6 October 2005 (YouTube, s5sDZdBzapk at 2:34), as Lost City 377's p_delay(1); OSRS has both lines at once. Unlike food, a potion sets no eating clock and costs no attack time.
 */
export const drink: itemInteractionActionHandler = async ({ player, itemId, itemSlot }) => {
    const dose = potionOf(itemId);
    const held = player.inventory.items[itemSlot];
    if (!dose || !held || held.itemId !== itemId || isDying(player)) {
        return;
    }
    const { potion, dosesLeft } = dose;
    const next = dosesLeft > 1 ? potion.doses[potion.doses.length - dosesLeft + 1] : VIAL;
    player.inventory.set(itemSlot, { itemId: next, amount: 1 });
    player.playAnimation(animationIds.eat);
    player.playSound(DRINK_SOUND);
    player.sendMessage(potion.message);
    await apply(player, potion);
    player.tickQueue.requestTicks({ ticks: DOSES_LINE_TICKS, type: QueueType.SOFT }).then(
        () => player.sendMessage(dosesLine(dosesLeft - 1)),
        () => undefined,
    );
};

export default {
    pluginId: 'rs:drinking',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: potions.flatMap(potion => potion.doses),
            options: 'drink',
            handler: drink,
            cancelOtherActions: false,
        },
    ],
};
