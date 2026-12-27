import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';
import { onTheirTurn, stepThrough } from '@plugins/objects/doors/walk-through-door';

/**
 * The entrance of Jaldraocht, the pyramid of Desert Treasure, from the inside, where the Pharaoh's sceptre sets one down: the clicked half stands open for two
 * ticks with whoever clicked in it, and shuts behind them as they step out (OSRS 3199, t8018 to t8020, and 3021, t20, twice).
 *
 * From the outside it is Desert Treasure's to open, and that is not built.
 */
const HALVES = ['rs:object/6545', 'rs:object/6547'];
const OPEN = { 6545: 6546, 6547: 6548 } as Record<number, number>;
const OPEN_TICKS = 2;

const throughEntrance: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.y > object.y) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await onTheirTurn(player);
    player.playSound('rs:sound/door_open');
    void player.instance.replaceGameObject(OPEN[object.objectId], object, OPEN_TICKS);
    stepThrough(player, new Position(object.x, object.y, object.level));
    await player.delayManager.applyDelay(OPEN_TICKS);
    stepThrough(player, new Position(object.x, object.y + 1, object.level));
};

export default {
    pluginId: 'rs:jaldraocht',
    hooks: [{ type: 'object_interaction', objectIds: HALVES, options: 'open', walkTo: true, handler: throughEntrance }],
} satisfies ContentPlugin;
