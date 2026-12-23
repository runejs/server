import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { QueueType } from '@engine/world/actor/tick-queue';

/**
 * The broken bridge north of Fenkenstrain's Castle, towards the mausoleum ("There's no way to cross this bridge."). It was no
 * shortcut in 2006: OSRS made it one in September 2025. Before that Cross only took the player onto the piece they clicked,
 * without a word or a sound: at a walk though they have run switched on, from the tick after the click (OSRS cap369, 24 June
 * 2025, eight clicks from t562 to t767).
 */
const cross = async ({ player, position }: ObjectInteractionAction): Promise<void> => {
    const queue = player.walkingQueue;
    const nextTick = () => player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
    // The way the client sent along with the click is not the one taken
    queue.clear();
    try {
        await nextTick();
        queue.speed = 'walk';
        player.pathfinding.walkToReach((x, y) => x === position.x && y === position.y);
        while (queue.moving()) {
            await nextTick();
        }
    } catch {
        // They clicked elsewhere: that is their own walk, at their own pace
    } finally {
        queue.speed = null;
    }
};

export default {
    pluginId: 'rs:mausoleum_bridge',
    hooks: [
        { type: 'object_interaction', objectIds: ['rs:object/5159', 'rs:object/5160'], options: 'cross', walkTo: false, handler: cross },
    ],
} satisfies ContentPlugin;
