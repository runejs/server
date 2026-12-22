import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { animationIds } from '@engine/world/config/animation-ids';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { boostStat, drainCurrentStat, healStat } from '@plugins/combat/core/effects';
import * as data from '../../../../data/config/drinks.json';
import { EAT_ATTACK_DELAY_TICKS, EAT_CLOCK_TICKS, type Eating, tell } from './eating.plugin';
import type { StatChange } from './potions';

/**
 * Ales, wines, spirits, tea and cocktails (data/config/drinks.json, with its sources). Unlike a potion, a drink is on
 * the food's clock: the next bite or drink three ticks on, and three on the attack timer (Lost City 377's consume.rs2).
 */
interface Drink extends Eating {
    leaves?: string;
    loose?: boolean;
    boost?: StatChange[];
    heal?: StatChange[];
    drain?: StatChange[];
}

const { ___source: _source, ___unverified: _unverified, ...drinks } = data as unknown as Record<string, Drink>;
const DRINK_SOUND = 'rs:sound/liquid';
const FOOD_CLOCK = 'clock_food';

const drink: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const it = Object.entries(drinks).find(([key]) => gameId(key) === itemId)?.[1];
    if (!it || player.inventory.items[itemSlot]?.itemId !== itemId) {
        return;
    }
    const now = player.tickQueue.currentTick;
    const clock = player.metadata[FOOD_CLOCK];
    if (typeof clock === 'number' && now < clock) {
        return;
    }
    player.metadata[FOOD_CLOCK] = now + EAT_CLOCK_TICKS;
    const combat = combatStateOf(player);
    if (Number.isFinite(combat.nextAttackTick)) {
        combat.nextAttackTick += EAT_ATTACK_DELAY_TICKS;
    }

    player.inventory.set(itemSlot, null);
    if (it.leaves) {
        const slot = it.loose ? player.inventory.getFirstOpenSlot() : itemSlot;
        player.inventory.set(slot, { itemId: gameId(it.leaves), amount: 1 });
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.playAnimation(animationIds.eat);
    player.playSound(DRINK_SOUND);

    const before = player.skills.hitpoints.level;
    it.boost?.forEach(change => boostStat(player, ...change));
    it.drain?.forEach(change => drainCurrentStat(player, ...change));
    it.heal?.forEach(change => healStat(player, ...change));
    tell(player, findItem(itemId)?.name ?? '', it, player.skills.hitpoints.level > before);
};

export default {
    pluginId: 'rs:drinks',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: Object.keys(drinks),
            options: 'drink',
            handler: drink,
            cancelOtherActions: true,
        },
    ],
};
