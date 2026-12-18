import { objectNumbers } from '@engine/action/hook/hook-refs';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { logger } from '@runejs/common';

const FountainIds = ['rs:object/879'];
const SinkIds = ['rs:object/14878', 'rs:object/873'];
const WellIds = ['rs:object/878'];
export const handler: itemOnObjectActionHandler = details => {
    const { player, objectConfig, item } = details;
    const itemDef = findItem(item.itemId);

    if (!itemDef) {
        logger.error(`No item found for fill container plugin: ${item.itemId}`);
        return;
    }

    if (item.itemId !== gameId('rs:bucket') && objectNumbers(WellIds).includes(objectConfig.gameId)) {
        player.sendMessage(`If I drop my ${itemDef.name.toLowerCase()} down there, I don't think I'm likely to get it back.`);
        return;
    }

    player.playAnimation(animationIds.fillContainerWithWater);
    player.playSound(soundIds.fillContainerWithWater, 7);
    player.removeFirstItem(item.itemId);
    switch (item.itemId) {
        case gameId('rs:bucket'):
            player.giveItem(gameId('rs:bucket_of_water'));
            break;
        case gameId('rs:jug'):
            player.giveItem(gameId('rs:jug_of_water'));
            break;
    }

    const objectName = details.objectConfig.name || '';
    if (!objectName) {
        logger.warn(`Fill container object ${details.object.objectId} has no name.`);
    }

    player.sendMessage(`You fill the ${itemDef.name.toLowerCase()} from the ${objectName.toLowerCase()}.`);
};

export default {
    pluginId: 'rs:fill_container',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: [...FountainIds, ...WellIds, ...SinkIds],
            itemIds: [gameId('rs:bucket'), gameId('rs:jug')],
            walkTo: true,
            handler,
        },
    ],
};
