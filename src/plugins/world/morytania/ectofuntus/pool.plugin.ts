import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { closeTrapdoor, openTrapdoor } from '@plugins/objects/trapdoors/trapdoor.plugin';

/**
 * Down to the pool of ectoplasm beneath the Ectofuntus: the temple's trapdoor, and a bucket filled at the bottom, all as in
 * OSRS recordings 376 (t6275 to t6453), 377 (t4 to t875) and 1846 (t12240). The stairs between are with the staircases, the
 * ladder out with the ladders and the short cut with Agility's.
 */
const TRAPDOOR = 'rs:object/5267';
const TRAPDOOR_OPEN = 'rs:object/5268';
const AT_THE_TOP = new Position(3669, 9888, 3);
const OPENS = { sound: 91, animation: 536 };
const CLOSES = { sound: 90, animation: 535 };

const POOL = ['rs:object/17116', 'rs:object/17117', 'rs:object/17118', 'rs:object/17119'];
const BUCKET = 'rs:bucket';
const SLIME = 'rs:bucket_of_slime';
const FILLS = 4471; // quest_ahoy_human_filling_bucket
const FILL_SOUND = 'rs:sound/fill_ectoplasm';
/** The bucket is full two ticks after the player bends to it. */
const DIP_TICKS = 2;
/** Anywhere on the pool will do from its edge: recorded five tiles out. */
const REACH = 10;

const climbDown: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You climb down through the trapdoor...');
    player.teleport(AT_THE_TOP.copy());
};

/**
 * One bucket a use, each with its line, as a film of 4 July 2006 has nine filled one after the other (YouTube, dTLr_7HhgXw at
 * 3:16). OSRS fills every bucket held, with one line.
 */
const fillBucket: itemOnObjectActionHandler = async ({ player }) => {
    player.playAnimation(FILLS);
    try {
        await player.tickQueue.requestTicks({ ticks: DIP_TICKS, type: QueueType.WEAK });
    } catch {
        // The player went on to something else
        return;
    }
    const slot = player.inventory.findIndex(gameId(BUCKET));
    if (slot === -1) {
        return;
    }
    player.inventory.set(slot, { itemId: gameId(SLIME), amount: 1 });
    player.playSound(FILL_SOUND);
    player.sendMessage('You fill the bucket with ectoplasm.');
};

export default {
    pluginId: 'rs:pool_of_slime',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: TRAPDOOR,
            options: 'open',
            walkTo: true,
            handler: openTrapdoor(TRAPDOOR_OPEN, OPENS.sound, OPENS.animation),
        },
        {
            type: 'object_interaction',
            objectIds: TRAPDOOR_OPEN,
            options: 'close',
            walkTo: true,
            handler: closeTrapdoor(CLOSES.sound, CLOSES.animation),
        },
        { type: 'object_interaction', objectIds: TRAPDOOR_OPEN, options: 'climb-down', walkTo: true, handler: climbDown },
        { type: 'item_on_object', objectIds: POOL, itemIds: BUCKET, walkTo: true, approachRange: REACH, handler: fillBucket },
    ],
} as ContentPlugin;
