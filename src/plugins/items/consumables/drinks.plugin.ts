import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { FULL_RUN_ENERGY, type Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { boostStat, drainCurrentStat, healStat } from '@plugins/combat/core/effects';
import { brews } from '../../../../data/config/brewing.json';
import * as data from '../../../../data/config/drinks.json';
import { EAT_ATTACK_DELAY_TICKS, EAT_CLOCK_TICKS, type Eating, tell } from './eating.plugin';
import { foodEffects } from './food-effects';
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
    /** Percent of run energy given back, when the drink restored hitpoints. */
    energy?: number;
    /** Its own animation, where it is not drunk from a glass. */
    animation?: number;
    /** Leaves the player so drunk that their view swings. */
    sways?: boolean;
}

// TypeScript's import of a JSON file adds a `default`, the whole of it
const { ___source: _source, ___unverified: _unverified, default: _default, ...glasses } = data as unknown as Record<string, Drink>;

/** Four pints, in a calquat's shell. */
const KEG_HOLDS = 4;
const EMPTY_KEG = 'rs:calquat_keg';
/** farming_keg_drink. */
const DRINKS_FROM_KEG = 2289;

/** An ale out of a keg does what it does out of a glass, a pint at a time. */
const kegs: Record<string, Drink> = Object.fromEntries(
    brews.flatMap(({ glass, keg }) =>
        glass.flatMap((pint, kind) =>
            Array.from({ length: KEG_HOLDS }, (_, left) => [
                `${keg[kind]}${left + 1}`,
                { ...glasses[pint], leaves: left === 0 ? EMPTY_KEG : `${keg[kind]}${left}`, animation: DRINKS_FROM_KEG },
            ]),
        ),
    ),
);
export const drinks: Record<string, Drink> = { ...glasses, ...kegs };
const DRINK_SOUND = 'rs:sound/liquid';
const FOOD_CLOCK = 'clock_food';

/**
 * A keg's drunkenness: the view swings from side to side (Lost City 289's `cam_shake(3, 0, 20, 2)`) for a minute, as the
 * RuneScape wiki has it in June 2007; Lost City has sixty ticks.
 */
const SWAY = { amplitude: 20, frequency: 2 };
const SWAY_TICKS = 100;
const lastSway = new WeakMap<Player, symbol>();

const sway = (player: Player): void => {
    const run = Symbol('sway');
    lastSway.set(player, run);
    player.camera.shake('yaw', 0, SWAY.amplitude, SWAY.frequency);
    player.tickQueue.requestTicks({ ticks: SWAY_TICKS, type: QueueType.SOFT }).then(
        () => {
            // Another keg meanwhile has a minute of its own
            if (lastSway.get(player) === run) {
                player.camera.shake('yaw', 0, 0, 0);
            }
        },
        () => undefined,
    );
};

const drink: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const it = Object.entries(drinks).find(([key]) => gameId(key) === itemId)?.[1];
    if (!it || player.inventory.items[itemSlot]?.itemId !== itemId) {
        return;
    }
    if (!it.quick) {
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
    }

    player.inventory.set(itemSlot, null);
    if (it.leaves) {
        const slot = it.loose ? player.inventory.getFirstOpenSlot() : itemSlot;
        player.inventory.set(slot, { itemId: gameId(it.leaves), amount: 1 });
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.playAnimation(it.animation ?? animationIds.eat);
    player.playSound(DRINK_SOUND);

    if (it.effect) {
        foodEffects[it.effect](player);
        return;
    }
    const before = player.skills.hitpoints.level;
    it.boost?.forEach(change => boostStat(player, ...change));
    it.drain?.forEach(change => drainCurrentStat(player, ...change));
    it.heal?.forEach(change => healStat(player, ...change));
    const healed = player.skills.hitpoints.level > before;
    if (healed && it.energy) {
        player.setRunEnergy(player.runEnergy + (FULL_RUN_ENERGY * it.energy) / 100);
    }
    tell(player, findItem(itemId)?.name ?? '', it, healed);
    if (it.sways) {
        sway(player);
    }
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
