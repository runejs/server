import type { Npc } from '@engine/world/actor/npc';

export type Tile = readonly [number, number];

/** Through whatever stands there, slantwise first. */
export const walksBy = ({ walkingQueue, position }: Npc, way: readonly Tile[]): void => {
    walkingQueue.clear();
    walkingQueue.valid = true;
    walkingQueue.forced = true;
    let { x, y } = position;
    for (const [toX, toY] of way) {
        while (x !== toX || y !== toY) {
            x += Math.sign(toX - x);
            y += Math.sign(toY - y);
            walkingQueue.add(x, y);
        }
    }
};
