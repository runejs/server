import type { ItemOnObjectAction, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/num';
/**
 * @Author NickNick
 */
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import {
    altars,
    combinationRunes,
    getEntityByAttr,
    getEntityIds,
    runeMultiplier,
    runes,
} from '@plugins/skills/runecrafting/runecrafting-constants';
import type { RunecraftingCombinationRune } from '@plugins/skills/runecrafting/runecrafting-types';
import { logger } from '@runejs/common';

/** What a player sees and hears as they bind runes: OSRS recording 822 (r224), ticks 202-208. */
const CRAFT_ANIMATION = 791; // human_runecraft
const CRAFT_GRAPHIC = { id: 186, height: 92, delay: 0 }; // runecrafting
const CRAFT_SOUND = 2710; // bind_runes
// The recorded wording ("into runes.", not the rune's name), sent with every craft
const CRAFT_MESSAGE = "You bind the temple's power into runes.";

/**
 * The essence a craft uses: an altar that takes rune essence uses it when the player has any, else pure essence;
 * never both in one craft (OSRS, as Lost City 377's `runecraft_count_essence` notes). Pure-only altars take pure.
 */
const essenceToBind = (player: Player, essence: number[]): { id: number; count: number } | null => {
    const rune = gameId('rs:rune_essence');
    const pure = gameId('rs:pure_essence');
    if (essence.includes(rune)) {
        const count = player.inventory.findAll(rune).length;
        if (count > 0) {
            return { id: rune, count };
        }
    }
    if (essence.includes(pure)) {
        const count = player.inventory.findAll(pure).length;
        if (count > 0) {
            return { id: pure, count };
        }
    }
    return null;
};

const craftRune = (player: Player, objectId: number): void => {
    const rune = getEntityByAttr(runes, 'altar.craftingId', objectId);

    if (!rune) {
        logger.error(`No rune [crafting] found for runecrafting plugin: ${objectId}`);
        return;
    }

    const runeDetails = findItem(rune.id);

    if (!runeDetails) {
        logger.warn(`Could not find rune details for rune id ${rune.id}`);
        return;
    }

    const level = player.skills.get(Skill.RUNECRAFTING).level;
    if (level < rune.level) {
        player.sendMessage(`You need a runecrafting level of ${rune.level} to craft ${runeDetails.name}.`);
        return;
    }
    const essence = essenceToBind(player, rune.essence);
    if (!essence) {
        // Lost City 377's mesboxes, which name the essence the altar takes
        const pureOnly = !rune.essence.includes(gameId('rs:rune_essence'));
        void player.sendMessage(`You do not have any ${pureOnly ? 'pure' : 'rune'} essences to bind.`, true);
        return;
    }

    player.playAnimation(CRAFT_ANIMATION);
    player.playGraphics(CRAFT_GRAPHIC);
    player.playSound(CRAFT_SOUND);
    player.inventory.findAll(essence.id).forEach(index => player.inventory.remove(index));
    player.skills.addExp(Skill.RUNECRAFTING, rune.xp * essence.count);
    player.sendMessage(CRAFT_MESSAGE);
    player.inventory.add({ itemId: rune.id, amount: runeMultiplier(rune.id, level) * essence.count });
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

const craftRuneAtAltar: objectInteractionActionHandler = ({ player, object }: ObjectInteractionAction) => craftRune(player, object.objectId);

function getCombinationRuneByAltar(itemId: number, objectId: number): RunecraftingCombinationRune | undefined {
    for (const combinationRune of combinationRunes.values()) {
        const altarIndex = combinationRune.altar.findIndex(altar => altar.craftingId === objectId);
        if (altarIndex > -1 && combinationRune.talisman[altarIndex ^ 1].id === itemId) {
            return combinationRune;
        }
    }
    return undefined;
}

const craftCombinationRune: itemOnObjectActionHandler = (details: ItemOnObjectAction) => {
    const { player, object, item } = details;
    // Essence used on an altar binds it, as the altar's Craft-rune does
    if (item.itemId === gameId('rs:rune_essence') || item.itemId === gameId('rs:pure_essence')) {
        craftRune(player, object.objectId);
        return;
    }
    const rune = getCombinationRuneByAltar(item.itemId, object.objectId);
    if (!rune) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }

    const altarIndex = rune.altar.findIndex(altar => object.objectId === altar.craftingId);
    const shouldBreakTalisman = randomBetween(0, 1) === 1;
    const requiredRunesIndex = player.inventory.findIndex(rune.runes[altarIndex ^ 1].id);
    if (requiredRunesIndex < 0) {
        player.sendMessage(`You don't have any runes to bind.`);
        return;
    }
    const runeDetails = findItem(rune.id);

    if (!runeDetails) {
        logger.warn(`Could not find rune details for rune id ${rune.id}`);
        return;
    }

    const level = player.skills.get(Skill.RUNECRAFTING).level;
    if (level < rune.level) {
        player.sendMessage(`You need a runecrafting level of ${rune.level} to craft ${runeDetails.name}.`);
        return;
    }

    const essenceAvailable = player.inventory.findAll(gameId('rs:pure_essence')).length;
    const requiredRunesAvailable = player.inventory.amountInStack(requiredRunesIndex);
    if (essenceAvailable > 0 && requiredRunesIndex > 0) {
        const amountToCraft = Math.min(essenceAvailable, requiredRunesAvailable);

        // Remove runes from inventory
        if (amountToCraft === requiredRunesAvailable) {
            player.inventory.remove(requiredRunesIndex, false);
        } else {
            player.inventory.set(requiredRunesIndex, {
                itemId: rune.runes[altarIndex ^ 1].id,
                amount: requiredRunesAvailable - amountToCraft,
            });
        }
        // Remove essence from inventory.
        for (let i = 0; i < amountToCraft; i++) {
            player.inventory.removeFirst(gameId('rs:pure_essence'));
        }
        // Add crafted runes to inventory.
        player.inventory.add({ itemId: rune.id, amount: amountToCraft });
        // Add experience
        player.skills.addExp(Skill.RUNECRAFTING, rune.xp[altarIndex] * essenceAvailable);
        if (shouldBreakTalisman) {
            player.inventory.removeFirst(item.itemId);
        }
        // Update widget items.
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
        player.sendMessage(`You craft some ${runeDetails.name}.`);
        return;
    }
    //
    player.sendMessage(`You do not have any pure essence to bind.`);
};

export default {
    pluginId: 'rs:runecrafting',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: getEntityIds(altars, 'craftingId'),
            walkTo: true,
            handler: craftRuneAtAltar,
        },
        {
            type: 'item_on_object',
            objectIds: getEntityIds(altars, 'craftingId'),
            walkTo: true,
            handler: craftCombinationRune,
        },
    ],
};
