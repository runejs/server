import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { rollBetween, streamOf } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { isNpc } from '@engine/world/actor/util';
import { directionData } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { type Cocoon, cocoonsNear } from './cocoons';

/**
 * The Kalphite Queen's young: a blow at her, in either form and whether it hurts or not, may set off the cocoons near her. One after another they
 * burst, and out of each comes a worker that fights whoever is there. 101 of them are recorded (OSRS 96, 1757, 3276): the tick after the blow
 * the first, eight ticks between them; the cocoon opens (1174) and is heard (556), the worker hatches (1188) on its very tile, is two tiles
 * before it a tick later, and the cocoon closes (1175) after four.
 *
 * One blow in twenty is Lost City 377's (kalphite_queen.rs2), and the recordings bear it out: 66 of 1,485 set them off, one in 22.5, some of them
 * with no cocoon in reach. Not taken from it: that all burst at once, and in her first form only below 175 hitpoints; recorded after 15 to 60 damage.
 *
 * UNVERIFIED (SQ-15): that a worker is gone after 500 ticks if nobody kills it, which is Lost City's guess; the longest recorded was there for 328 as
 * the player left. A recording of somebody staying in the chamber would settle it.
 */
const QUEENS = ['rs:kalphite_queen', 'rs:kalphite_queen:1160'];
const WORKER = 'rs:kalphite_worker:1156';
const COCOON = { objectId: 3833, type: 10, level: 0 };
const ONE_BLOW_IN = 20;
const BETWEEN = 8;
const OPENS = { animation: 1174, sound: 'rs:sound/kalthite_egg_crack', heardWithin: 10 } as const;
const CLOSES = { animation: 1175, after: 4 };
const HATCHES = 1188;
const COMES_OUT = 2;
const STAYS = 500;
const STROLLS = 5;

const roll = streamOf('kalphite-cocoons');

const bursts = async (instance: WorldInstance, { x, y, orientation, opens }: Cocoon): Promise<void> => {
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

const setsOff: combatHitActionHandler = async ({ target, source, hit }) => {
    // Poison is nobody's blow
    const isBlow = source !== null && hit.kind !== 'poison';
    if (!isBlow || !isNpc(target) || !QUEENS.includes(target.key) || rollBetween(roll, 1, ONE_BLOW_IN) !== 1) {
        return;
    }
    const { instance } = target;
    const near = cocoonsNear(target.position);
    await schedule(1);
    for (const [place, cocoon] of near.entries()) {
        if (place > 0) {
            await schedule(BETWEEN);
        }
        void bursts(instance, cocoon);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:kalphite_cocoons',
    hooks: [{ type: 'combat_hit', targets: 'npc', npcs: QUEENS, handler: action => void setsOff(action) }],
};

export default plugin;
