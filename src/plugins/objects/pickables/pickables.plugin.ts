import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { playersOnline, respawnTicks } from '@engine/world/skill-util/respawn';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { logger } from '@runejs/common';

const PICK_ANIMATION = 827;
const PICK_SOUND = 2581;
/**
 * Picking takes one tick, during which the player is delayed: input is ignored and the crop cannot be picked
 * twice, exactly as a normal delay behaves (see `docs/delays.md`).
 */
const PICK_TICKS = 1;
/** Flax usually stays when it is picked, and vanishes one time in ten. */
const FLAX_DEPLETION_CHANCE = 0.1;

/**
 * What each crop gives, what is said, what is said with no room for it, and how long it stays gone (Lost City 377's
 * pickables.rs2, which has all but the cabbage and the flax come back sooner on a full world; OSRS recordings have the potato's 49 ticks, the wheat's 19 and the flax's 9).
 */
const CROPS: Record<string, { item: string; picked: string; noRoom: string; regrows: () => number }> = {
    Wheat: {
        item: 'rs:grain',
        picked: 'You pick some grain.',
        noRoom: "You can't carry any more grain.",
        regrows: () => respawnTicks(20, playersOnline()),
    },
    Onion: {
        item: 'rs:onion',
        picked: 'You pick an onion.',
        noRoom: "You don't have room for this onion.",
        regrows: () => respawnTicks(50, playersOnline()),
    },
    Potato: {
        item: 'rs:potato',
        picked: 'You pick a potato.',
        noRoom: "You don't have room for this potato.",
        regrows: () => respawnTicks(50, playersOnline()),
    },
    Cabbage: {
        item: 'rs:cabbage',
        picked: 'You pick a cabbage.',
        noRoom: "You don't have room for this cabbage.",
        regrows: () => standsFor(70),
    },
    Flax: { item: 'rs:flax', picked: 'You pick some flax.', noRoom: "You can't carry any more flax.", regrows: () => standsFor(10) },
};

/**
 * The cabbages in Draynor Manor's grounds: an item of their own, that tastes better (OSRS wiki, whose hundred ticks to grow
 * again this is).
 */
const MANOR_CABBAGE = 11494;
const MANOR_CABBAGE_ITEM = 'rs:cabbage:1967';
const MANOR_REGROW_TICKS = standsFor(100);

export const action: objectInteractionActionHandler = async ({ player, objectConfig, object }) => {
    const crop = CROPS[objectConfig.name ?? ''];
    if (!crop) {
        logger.warn(`No crop to pick from object ${object.objectId}, ${objectConfig.name}`);
        return;
    }
    // Everything but flax is picked standing on it, or found too much to carry there (Lost City's `pickup_loc_floor`;
    // the step comes with the animation, OSRS cap1718 t1993, cap75 t21281)
    const stepOnto = () => objectConfig.name !== 'Flax' && player.walkingQueue.stepOnto(new Position(object.x, object.y, object.level));
    if (player.inventory.isFull()) {
        player.sendMessage(crop.noRoom);
        stepOnto();
        return;
    }

    if (objectConfig.name === 'Flax' && skillTurnTaken(player, { work: 'flax', object })) {
        return;
    }

    const fromManor = object.objectId === MANOR_CABBAGE;

    player.playAnimation(PICK_ANIMATION);
    stepOnto();
    await player.delayManager.applyDelay(PICK_TICKS);

    player.sendMessage(crop.picked);
    player.playSound(PICK_SOUND);
    if (objectConfig.name !== 'Flax' || random() < FLAX_DEPLETION_CHANCE) {
        player.instance.hideGameObjectTemporarily(object, fromManor ? MANOR_REGROW_TICKS : crop.regrows());
    }
    giveOrDrop(player, { itemId: gameId(fromManor ? MANOR_CABBAGE_ITEM : crop.item), amount: 1 });
};

export default {
    pluginId: 'rs:pickables',
    hooks: [
        {
            // Wheat, cabbage, onion and potato wait the arrive delay themselves, as 2004Scape's scripts do
            type: 'object_interaction',
            objectIds: [
                'rs:object/313',
                'rs:object/5583',
                'rs:object/5584',
                'rs:object/5585',
                'rs:object/1161',
                'rs:object/11494',
                'rs:object/3366',
                'rs:object/312',
            ],
            options: ['pick'],
            walkTo: true,
            scriptArriveDelay: true,
            handler: action,
        },
        {
            // Flax does not (2004Scape's flax_ground)
            type: 'object_interaction',
            objectIds: ['rs:object/2646'],
            options: ['pick'],
            walkTo: true,
            handler: action,
        },
    ],
};
