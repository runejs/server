import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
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
            return { itemId: gameId('rs:grain'), prefix: 'some' };
        case 'Onion':
            return { itemId: gameId('rs:onion'), prefix: 'an' };
        case 'Potato':
            return { itemId: gameId('rs:potato'), prefix: 'a' };
        case 'Flax':
            return { itemId: gameId('rs:flax'), prefix: 'some' };
        default:
            return { itemId: gameId('rs:cabbage'), prefix: 'some' };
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
    await player.delayManager.applyDelay(PICK_TICKS);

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
            // Wheat, cabbage, onion and potato wait the arrive delay themselves, as 2004Scape's scripts do
            type: 'object_interaction',
            objectIds: ['rs:object/313', 'rs:object/1161', 'rs:object/3366', 'rs:object/312'],
            options: ['pick'],
            walkTo: true,
            scriptArriveDelay: true,
            handler: action,
        },
        {
            // Flax does not (2004Scape's flax_ground); 5583 to 5585 came after 2004Scape's maps and are left so
            type: 'object_interaction',
            objectIds: ['rs:object/5583', 'rs:object/5584', 'rs:object/5585', 'rs:object/2646'],
            options: ['pick'],
            walkTo: true,
            handler: action,
        },
    ],
};
