import type { ItemOnObjectAction, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/num';
/**
 * @Author NickNick
 */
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

const craftRune: objectInteractionActionHandler = (details: ObjectInteractionAction) => {
    const { player, object } = details;
    const rune = getEntityByAttr(runes, 'altar.craftingId', object.objectId);

    if (!rune) {
        logger.error(`No rune [crafting] found for runecrafting plugin: ${object.objectId}`);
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
    let essenceAvailable = 0;
    rune.essence.forEach(essenceId => {
        essenceAvailable += player.inventory.findAll(essenceId).length;
    });

    if (essenceAvailable > 0) {
        // Remove essence from inventory.
        rune.essence.forEach(essenceId => {
            player.inventory.findAll(essenceId).forEach(index => {
                player.inventory.remove(index);
            });
        });
        // Add crafted runes to inventory.
        player.inventory.add({ itemId: rune.id, amount: runeMultiplier(rune.id, level) * essenceAvailable });
        // Add experience
        player.skills.addExp(Skill.RUNECRAFTING, rune.xp * essenceAvailable);
        // Update widget items.
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
        return;
    }

    player.sendMessage(`You do not have any rune essence to bind.`);
};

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
            handler: craftRune,
        },
        {
            type: 'item_on_object',
            objectIds: getEntityIds(altars, 'craftingId'),
            walkTo: true,
            handler: craftCombinationRune,
        },
    ],
};
