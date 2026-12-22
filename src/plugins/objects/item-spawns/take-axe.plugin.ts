import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { objectIds } from '@engine/world/config/object-ids';
import { logger } from '@runejs/common';
import { giveOrDrop } from '@plugins/items/give-or-drop';

const itemMappings: Record<number, number> = {
    [objectIds.lumbridgeAxeInLogs]: gameId('rs:bronze_axe'),
};

export const action: objectInteractionActionHandler = details => {
    const { player, option } = details;

    const name = details.objectConfig.name || '';
    if (!name) {
        logger.warn(`Object ${details.object.objectId} has no name.`);
    }

    switch (option) {
        case 'take-axe':
            player.playAnimation(827);
            player.sendMessage(`You take the axe.`);
            player.playSound(2581);
            // UNVERIFIED (FP-3): with no room it falls at the feet, Lost City's engine rule; no source has a line for it. A
            // 2005-07 video of the axe taken with a full pack would settle it.
            giveOrDrop(player, { itemId: itemMappings[details.object.objectId], amount: 1 });
            return;
        default:
            player.sendMessage(`This has not been implemented.`);
            return;
    }
};

export default {
    pluginId: 'rs:take_axe',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [objectIds.lumbridgeAxeInLogs],
            options: ['take-axe'],
            walkTo: true,
            handler: action,
        },
    ],
};
