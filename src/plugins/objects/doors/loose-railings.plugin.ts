import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { Glide, onObstacle, pDelay, tick, walkOver } from '../../skills/agility/obstacles';

/**
 * The loose railings a player squeezes through: the Tree Gnome Village's maze (2186), as OSRS records it (cap1694 t2847-2850
 * and t3388-3391), and the fence of McGrubor's Wood (51), squeezed through the same way; Lost City 377's mcgrubors_wood.rs2
 * has its message and its glide of a tile, and says its own animation there is a guess.
 */

/** railing_squeeze. */
const SQUEEZE = 3844;

/** The edge of its tile a railing stands on, by its orientation: west, north, east, south. */
const EDGES = [
    { dx: -1, dy: 0, out: Glide.WEST, back: Glide.EAST },
    { dx: 0, dy: 1, out: Glide.NORTH, back: Glide.SOUTH },
    { dx: 1, dy: 0, out: Glide.EAST, back: Glide.WEST },
    { dx: 0, dy: -1, out: Glide.SOUTH, back: Glide.NORTH },
];

const squeezeThrough = ({ player, position, object }: ObjectInteractionAction): Promise<void> => {
    const { dx, dy, out, back } = EDGES[object.orientation & 3];
    const onItsSide = (player.position.x - position.x) * dx + (player.position.y - position.y) * dy <= 0;
    return onObstacle(player, async () => {
        await pDelay(1);
        const from = onItsSide ? position : new Position(position.x + dx, position.y + dy, position.level);
        if (player.position.x !== from.x || player.position.y !== from.y) {
            await walkOver(player, from.x - player.position.x, from.y - player.position.y);
        } else {
            await tick();
        }
        player.sendMessage('You squeeze through the loose railing.');
        player.playAnimation(SQUEEZE);
        const { x, y, level } = player.position;
        const way = onItsSide ? 1 : -1;
        player.exactMove(new Position(x + dx * way, y + dy * way, level), 90, onItsSide ? out : back, false, 15);
        await pDelay(2);
    });
};

export default {
    pluginId: 'rs:loose_railings',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: ['rs:object/2186', 'rs:object/51'],
            options: 'squeeze-through',
            walkTo: true,
            arriveDelay: false,
            handler: squeezeThrough,
        },
    ],
};
