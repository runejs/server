import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { QueueType } from '@engine/world/actor/tick-queue';
import * as data from '../../../../data/config/water-sources.json';

/** human_fillbucket_sandpit */
const FILL_ANIMATION = 895;
const SAND_BUCKET = 'rs:sound/sand_bucket';
const TICKS_EACH = 2;

/**
 * Buckets on a sandpit: every one held is filled, one every two ticks, each with the animation, the sound and its line
 * (OSRS, r227/cap75 t20491-20507), until the player does something else.
 *
 * UNVERIFIED (WA-3): that one use fills them all. Lost City 377's glass.rs2, from 2004, fills one a use, with no sound; a
 * 2006 video at a sandpit would settle it.
 */
const fillWithSand = async ({ player }: ItemOnObjectAction): Promise<void> => {
    const bucket = gameId('rs:bucket');
    for (;;) {
        const slot = player.inventory.findIndex(bucket);
        if (slot === -1) {
            return;
        }
        const filled = { itemId: gameId('rs:bucket_of_sand'), amount: 1 };
        player.inventory.set(slot, filled);
        player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, filled);
        player.playAnimation(FILL_ANIMATION);
        player.playSound(SAND_BUCKET);
        player.sendMessage('You fill the bucket with sand.');
        try {
            await player.tickQueue.requestTicks({ ticks: TICKS_EACH, type: QueueType.WEAK });
        } catch {
            return;
        }
    }
};

export default {
    pluginId: 'rs:sandpit',
    hooks: [{ type: 'item_on_object', objectIds: Object.keys(data.sandpits), itemIds: 'rs:bucket', walkTo: true, handler: fillWithSand }],
} as ContentPlugin;
