import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { random } from '@engine/util/rng';
import { itemIds } from '@engine/world/config/item-ids';
import { logger } from '@runejs/common';

const PICK_ANIMATION = 827;
const PICK_SOUND = 2581;
/**
 * Picking takes one tick, during which the player is delayed: input is ignored and the crop cannot be picked
 * twice, exactly as a normal delay behaves (see `docs/delays.md`).
 */
const PICK_TICKS = 1;
/**
 * How long a picked crop stays gone. Flax is the exception: it usually stays, and vanishes one time in ten.
 */
const REGROW_TICKS = 30;
const FLAX_DEPLETION_CHANCE = 0.1;

const pickable = (objectName: string | null | undefined): { itemId: number; prefix: string } => {
    switch (objectName) {
        case 'Wheat':
            return { itemId: itemIds.grain, prefix: 'some' };
        case 'Onion':
            return { itemId: itemIds.onion, prefix: 'an' };
        case 'Potato':
            return { itemId: itemIds.potato, prefix: 'a' };
        case 'Flax':
            return { itemId: itemIds.flax, prefix: 'some' };
        default:
            return { itemId: itemIds.cabbage, prefix: 'some' };
    }
};

export const action: objectInteractionActionHandler = async details => {
    const { player, objectConfig, object, option } = details;
    const { itemId, prefix } = pickable(objectConfig.name);
    const pickedItem = findItem(itemId);

    if (!pickedItem) {
        logger.warn(`Could not find item for pickable with id ${itemId}`);
        return;
    }

    player.playAnimation(PICK_ANIMATION);
    player.delayManager.applyDelay(PICK_TICKS);
    await player.tickQueue.requestTicks({ ticks: PICK_TICKS });

    player.sendMessage(
        `You ${option} the ${(objectConfig.name || '').toLowerCase()} and receive ${prefix} ${pickedItem.name.toLowerCase()}.`,
    );
    player.playSound(PICK_SOUND, 7);
    if (objectConfig.name !== 'Flax' || random() < FLAX_DEPLETION_CHANCE) {
        player.instance.hideGameObjectTemporarily(object, REGROW_TICKS);
    }
    player.giveItem(pickedItem.gameId);
};

export default {
    pluginId: 'rs:pickables',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [313, 5583, 5584, 5585, 1161, 3366, 312, 2646],
            options: ['pick'],
            walkTo: true,
            handler: action,
        },
    ],
};
