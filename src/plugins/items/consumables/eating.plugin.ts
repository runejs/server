import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { logger } from '@runejs/common';
import * as eating from '../../../../data/config/eating.json';
import { changeSkill, foodEffects } from './food-effects';

/**
 * How many ticks after a bite the next may be taken, unless the food says otherwise (pies, cakes and pizzas). Until
 * then nothing else on the same clock can be eaten. Kept as the tick the next bite is allowed, as 2004scape keeps
 * %eat_delay against map_clock, so it does not hang on where in the tick the click is handled.
 */
export const EAT_CLOCK_TICKS = 3;

/**
 * A food's lines and bite from `data/config/eating.json` (2004scape's consume_messages): `first` and `second` are its
 * two lines, null for none; `healedFirst` replaces the first and `healed` is the second when it restored hitpoints;
 * `said` speaks the second aloud; `ticks` is how soon the next bite may follow.
 */
export interface Eating {
    first?: string | null;
    second?: string | null;
    healedFirst?: string | null;
    healed?: string | null;
    said?: boolean;
    /** What is said instead of eating it. */
    refused?: string;
    /** That comes in a box, and not in the chat. */
    boxed?: boolean;
    /** An effect of its own, in food-effects.ts, lines and all. */
    effect?: string;
    /** Neither waits for the last bite nor holds up the next, nor the next attack: gnome food. */
    quick?: boolean;
    ticks?: number;
}

const eatingOf = (key: string | undefined): Eating => (key ? ((eating as Record<string, Eating>)[key] ?? {}) : {});

/**
 * What the player is told, as 2004scape's consume_effect_messages: the first line ("You eat the <name>." unless the
 * food has its own), then, when it restored hitpoints, "It heals some health." (or its own); a second line of the
 * food's own shows when no healing line does, or is said aloud.
 */
export const tell = (player: Player, name: string, food: Eating, healed: boolean): void => {
    if (healed && food.healedFirst) {
        player.sendMessage(food.healedFirst);
    } else if (food.first !== null) {
        player.sendMessage(food.first ?? `You eat the ${name.toLowerCase()}.`);
    }
    const healingLine = healed && food.healed !== null;
    if (healingLine) {
        player.sendMessage(food.healed ?? 'It heals some health.');
    }
    if (food.said && food.second) {
        player.forceChat(food.second);
    } else if (food.second && !healingLine) {
        player.sendMessage(food.second.replace('{person}', player.appearance.gender === 0 ? 'man' : 'woman'));
    }
};

/**
 * Eating pushes the next attack back three ticks, added to the attack timer as it stands (`player_consume_item`).
 */
export const EAT_ATTACK_DELAY_TICKS = 3;

export const action: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot, itemDetails } = details;
    const food = eatingOf(itemDetails.key);
    if (food.refused) {
        if (food.boxed) {
            void dialogue([player], [text => food.refused!]);
        } else {
            player.sendMessage(food.refused);
        }
        return;
    }
    const effects = itemDetails.metadata?.consume_effects;
    const own = food.effect ? foodEffects[food.effect] : undefined;
    if (!own && !(itemDetails.consumable && effects?.clock && !effects.special)) {
        logger.warn(`${itemDetails.key} (${itemId}) has an Eat option and no food data: data/config/items, data/config/eating.json`);
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const clock = `clock_${effects?.clock ?? 'food'}`;
    const now = player.tickQueue.currentTick;
    // Too soon after the last bite
    if (!food.quick && typeof player.metadata[clock] === 'number' && now < player.metadata[clock]) {
        return;
    }

    const inventoryItem = player.inventory.items[itemSlot];

    if (!inventoryItem || inventoryItem.itemId !== itemId) {
        return;
    }

    const replacementItemDetails = effects?.replaced_by ? findItem(effects.replaced_by) : null;

    if (replacementItemDetails) {
        player.inventory.items[itemSlot] = { itemId: replacementItemDetails.gameId, amount: 1 };
    } else {
        player.inventory.items[itemSlot] = null;
    }
    player.playSound(soundIds.eat);
    player.playAnimation(animationIds.eat);

    details.player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, details.player.inventory);

    if (!food.quick) {
        player.metadata[clock] = now + (food.ticks ?? EAT_CLOCK_TICKS);

        // A bite in a fight costs three ticks of the attack timer; a timer long past stays past, as the game's does
        const combat = combatStateOf(player);
        if (Number.isFinite(combat.nextAttackTick)) {
            combat.nextAttackTick += EAT_ATTACK_DELAY_TICKS;
        }
    }
    if (own) {
        own(player);
        return;
    }

    const energy = effects?.energy;
    if (energy) {
        const restored = Array.isArray(energy) ? randomBetween(energy[0], energy[1]) : energy;
        player.setRunEnergy(player.runEnergy + restored * 100);
    }
    let healed = false;
    for (const [skill, change] of Object.entries(effects?.skills ?? {})) {
        healed = changeSkill(player, skill as SkillName, change) || healed;
    }
    tell(player, itemDetails.name, food, healed);
};

export default {
    pluginId: 'rs:eating',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'eat',
            handler: action,
            cancelOtherActions: true,
        },
    ],
};
