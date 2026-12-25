import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { MINING_SOUNDS, PROSPECT_MESSAGES } from './mining.constants';
import { emptyRockIds, rockFor, rockIds } from './rocks';

/**
 * Prospecting, after Lost City 377's `skill_mining/scripts/prospect.rs2`: the line at once, the sound the next tick
 * (`p_delay(0)`), the answer two ticks after that (`p_delay(1)`), the player held throughout. Prospect existed until
 * OSRS removed it on 15 March 2023 (the 2023 "Mining" page's changes).
 */
export const prospect: objectInteractionActionHandler = async ({ player, object, position }) => {
    player.face(position);
    player.sendMessage(PROSPECT_MESSAGES.START);
    try {
        await player.delayManager.scriptDelay(0);
        player.playSound(MINING_SOUNDS.PROSPECT);
        await player.delayManager.scriptDelay(1);
    } catch {
        return;
    }

    const rock = rockFor(object.objectId);
    if (!rock) {
        player.sendMessage(PROSPECT_MESSAGES.EMPTY);
    } else if (rock.kind === 'essence') {
        player.sendMessage(PROSPECT_MESSAGES.ESSENCE);
    } else {
        player.sendMessage(`This rock contains ${rock.oreName}.`);
    }
};

export default {
    pluginId: 'rs:prospecting',
    hooks: [
        {
            type: 'object_interaction',
            options: ['prospect'],
            objectIds: [...rockIds(), ...emptyRockIds()],
            walkTo: true,
            handler: prospect,
        },
    ],
} as ContentPlugin;
