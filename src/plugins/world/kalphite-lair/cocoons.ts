import { activeWorld } from '@engine/world';
import { directionData } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';

/** Which way a cocoon opens. */
export type Way = 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';

export interface Cocoon {
    x: number;
    y: number;
    /** As the map has it turned. */
    orientation: number;
    opens: Way;
}

const cocoon = (x: number, y: number, orientation: number): Cocoon => ({
    x,
    y,
    orientation,
    opens: (['WEST', 'NORTH', 'EAST', 'SOUTH'] as const)[orientation],
});

/**
 * The thirteen cocoons of the Queen's chamber (object 3833), in the order in which those near her burst: recorded for the first eight, which
 * come one after another in it every time. The last five are too far from where anybody has fought her on record.
 */
export const COCOONS: Cocoon[] = [
    cocoon(3480, 9481, 1),
    cocoon(3477, 9481, 1),
    cocoon(3464, 9495, 2),
    cocoon(3472, 9508, 2),
    cocoon(3486, 9498, 3),
    cocoon(3482, 9502, 0),
    cocoon(3490, 9502, 2),
    cocoon(3486, 9506, 1),
    cocoon(3486, 9518, 3),
    cocoon(3488, 9518, 3),
    cocoon(3493, 9483, 1),
    cocoon(3502, 9501, 0),
    cocoon(3502, 9504, 0),
];

/** From her own tile, the south-western of her twenty-five, to theirs: 65 of 66 times recorded all of these burst and no other. */
const REACH = 9;

/** The cocoons that burst when a blow at a Queen who stands there sets them off, in their order. */
export const cocoonsNear = ({ x, y }: Pick<Position, 'x' | 'y'>): Cocoon[] =>
    COCOONS.filter(each => Math.max(Math.abs(each.x - x), Math.abs(each.y - y)) <= REACH);

const WORKER = 'rs:kalphite_worker:1156';
const COCOON = { objectId: 3833, type: 10, level: 0 };
const OPENS = { animation: 1174, sound: 'rs:sound/kalthite_egg_crack', heardWithin: 10 } as const;
const CLOSES = { animation: 1175, after: 4 };
const HATCHES = 1188;
const COMES_OUT = 2;
const STAYS = 500;
const STROLLS = 5;

/**
 * A cocoon bursts, and a worker comes out of it. The worker does not go when the Queen falls: 31 times recorded, those alive stayed until the player
 * left, 10 to 32 ticks later.
 *
 * UNVERIFIED (SQ-15): that a worker is gone after 500 ticks if nobody kills it, which is Lost City's guess; the longest recorded was there for 328 as
 * the player left. A recording of somebody staying in the chamber would settle it.
 */
export const bursts = async (instance: WorldInstance, { x, y, orientation, opens }: Cocoon): Promise<void> => {
    const object = { ...COCOON, x, y, orientation };
    const at = new Position(x, y, COCOON.level);
    instance.animateGameObject(object, OPENS.animation);
    activeWorld.playLocationSound(at, instance.instanceId, OPENS.sound, 1, OPENS.heardWithin, OPENS.heardWithin);
    const worker = await activeWorld.spawnNpc(WORKER, at, opens, STROLLS, instance, { respawn: false });
    worker.playAnimation(HATCHES);
    const { deltaX, deltaY } = directionData[opens];
    const { walkingQueue } = worker;
    walkingQueue.clear();
    walkingQueue.valid = true;
    walkingQueue.speed = 'run';
    walkingQueue.forced = true;
    for (let step = 1; step <= COMES_OUT; step++) {
        walkingQueue.add(x + deltaX * step, y + deltaY * step);
    }
    void schedule(STAYS).then(() => worker.exists && worker.despawn());
    await schedule(COMES_OUT);
    walkingQueue.speed = null;
    await schedule(CLOSES.after - COMES_OUT);
    instance.animateGameObject(object, CLOSES.animation);
};
