import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { Glide, onObstacle, pDelay, tick, walkOver } from '../../skills/agility/obstacles';

/**
 * The way into the Tree Gnome Stronghold, as OSRS records its gate (cap1149 t8111-8120 going in, cap1441 t10591-10601 coming
 * out); the Tree Gnome Village's is loose-railings.plugin's. The gate's leaves and the walls that keep others out meanwhile are Lost City 377's too (gnome_gate.rs2). What
 * The Grand Tree and Femi make of the gate that quest asks first (the-grand-tree/femi.ts).
 */

const GATE = { shut: 190, left: 191, right: 192, wall: 83 };
/** The gate's middle, where a player walks through. */
const GATE_X = 2461;

const strongholdGate = ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { x, y } = object;
    const leaving = player.position.y > y;
    const at = (objectId: number, dx: number, dy: number, orientation: number): LandscapeObject => ({
        objectId,
        x: x + dx,
        y: y + dy,
        level: 0,
        type: object.type,
        orientation,
    });
    const opened = [at(GATE.left, 0, 0, 2), at(GATE.right, 3, 0, 0), at(GATE.wall, 2, 0, 3), at(GATE.wall, 2, 1, 1)];
    return onObstacle(player, async () => {
        // Two ticks after arriving, along to the middle; two more there, and it opens
        await pDelay(1);
        const along = GATE_X - player.position.x;
        const outward = (leaving ? y + 2 : y - 1) - player.position.y;
        if (along !== 0 || outward !== 0) {
            await walkOver(player, along, outward);
            await tick();
        }
        const { instance } = player;
        instance.hideGameObject(object);
        opened.forEach(leaf => instance.spawnGameObject(leaf));
        await tick();
        await walkOver(player, 0, leaving ? -3 : 3);
        // The open leaf first: it shares the shut gate's tile, and the client takes away whatever stands there
        opened.forEach(leaf => instance.despawnGameObject(leaf));
        instance.showGameObject(object);
    });
};

const hook = (object: number, options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: `rs:object/${object}`,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:gnome_ways',
    hooks: [hook(GATE.shut, 'open', strongholdGate)],
};
