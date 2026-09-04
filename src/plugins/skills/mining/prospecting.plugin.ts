import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { getAllOreIds, getOreFromRock } from '@engine/world/config/harvestable-object';
import { soundIds } from '@engine/world/config/sound-ids';

/**
 * Examining a rock takes a few ticks, during which the player is delayed, before the answer comes.
 */
const PROSPECT_TICKS = 3;

const action: objectInteractionActionHandler = async details => {
    const { player } = details;
    const ore = getOreFromRock(details.object.objectId);
    const itemConfigId = typeof ore.items === 'string' ? ore.items : ore.items[0].itemConfigId;
    const oreItem = findItem(itemConfigId);

    if (!oreItem) {
        player.sendMessage('Sorry, something went wrong. Please report this to a developer.');
        return;
    }

    player.sendMessage('You examine the rock for ores.');
    player.face(details.position);
    player.playSound(soundIds.oreEmpty, 7, 0);
    player.delayManager.applyDelay(PROSPECT_TICKS);
    await player.tickQueue.requestTicks({ ticks: PROSPECT_TICKS });

    const oreName = oreItem.name.toLowerCase().replace(' ore', '');
    player.sendMessage(`This rock contains ${oreName}.`);
};

export default {
    pluginId: 'rs:prospecting',
    hooks: [
        {
            type: 'object_interaction',
            options: ['prospect'],
            objectIds: getAllOreIds(),
            walkTo: true,
            handler: action,
        },
    ],
};
