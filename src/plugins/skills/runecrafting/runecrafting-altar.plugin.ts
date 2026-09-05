import type { ItemOnObjectAction, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
/**
 * @Author NickNick
 */
import { altars, getEntityByAttr, getEntityIds, runes, talismans } from '@plugins/skills/runecrafting/runecrafting-constants';
import type { RunecraftingAltar } from '@plugins/skills/runecrafting/runecrafting-types';
import { logger } from '@runejs/common';

const enterAltar: itemOnObjectActionHandler = (details: ItemOnObjectAction) => {
    const { player, object, item } = details;
    const altar = getEntityByAttr(altars, 'entranceId', object.objectId);
    const rune = getEntityByAttr(runes, 'altar.entranceId', object.objectId);

    if (!altar) {
        logger.error(`No altar [entrance] found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }

    if (!rune) {
        logger.error(`No rune found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }

    if (item.itemId === gameId('rs:elemental_talisman')) {
        if (
            rune.talisman.id === gameId('rs:air_talisman') ||
            rune.talisman.id === gameId('rs:water_talisman') ||
            rune.talisman.id === gameId('rs:earth_talisman') ||
            rune.talisman.id === gameId('rs:fire_talisman')
        ) {
            finishEnterAltar(player, item, altar);
            return;
        }
    }

    // Wrong talisman.
    if (item.itemId !== rune.talisman.id) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }

    // Correct talisman.
    if (item.itemId === rune.talisman.id) {
        finishEnterAltar(player, item, altar);
    }
};

function finishEnterAltar(player: Player, item: Item, altar: RunecraftingAltar): void {
    const talisman = findItem(item.itemId);

    if (!talisman) {
        logger.error(`No talisman found for runecrafting altar plugin: ${item.itemId}`);
        return;
    }

    player.sendMessage(`You hold the ${talisman.name} towards the mysterious ruins.`);
    player.sendMessage(`You feel a powerful force take hold of you..`);
    player.teleport(altar.entrance);
}

const exitAltar: objectInteractionActionHandler = (details: ObjectInteractionAction) => {
    const { player, object } = details;
    const altar = getEntityByAttr(altars, 'portalId', object.objectId);

    if (!altar) {
        logger.error(`No altar [exit] found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }

    player.teleport(altar.exit);
};

export default {
    pluginId: 'rs:runecrafting_altars',
    hooks: [
        {
            type: 'item_on_object',
            itemIds: getEntityIds(talismans, 'id'),
            objectIds: getEntityIds(altars, 'entranceId'),
            walkTo: true,
            handler: enterAltar,
        },
        {
            type: 'object_interaction',
            objectIds: getEntityIds(altars, 'portalId'),
            walkTo: true,
            handler: exitAltar,
        },
    ],
};
