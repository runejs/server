import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { WorldInstance } from '@engine/world/instances';
import { standable } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { SEEN_FROM, type Shot, showsWhereItLands, throwsStone } from './siege';

/**
 * The gnomes' catapult beside Commander Montai, which throws a stone at Khazard's troops every ten ticks, all day: OSRS recordings 4005 (t428 to
 * t598, five) and 312 (t2729, t2739). Lost City 377's script on Montai's timer is the same, and has what the stone does: up to 3 to whoever is
 * within a tile of it.
 *
 * UNVERIFIED (CQ-120): when the stone is seen to come down, which is recorded four times: 7, 9, 9 and 10 ticks on, for 30, 33, 33 and 35 tiles
 * (Lost City: half the tiles, "far after the projectile lands"); that it comes down a tile west of where it was thrown at (one, one and two);
 * and the hurt. A recording of somebody standing there would settle them.
 */
const MONTAI = 'rs:commander_montai';
const CATAPULT = { id: 2180, at: new Position(2526, 3204, 0), throws: 443 };
const FIRES_EVERY = 10;
const FROM = new Position(2527, 3205, 0);
const AIMS_AT = { x: 2524, y: 3238, within: 5 };
const STONE = { id: 70, startHeight: 50, endHeight: 2, delay: 15, slope: 25, offset: 64 };
/** The client's cycle it lands in: so many, and ten more for each tile. */
const FLIES_FOR = 36;
const CYCLES_A_TILE = 10;
const IMPACT = 71;
const HURTS_AT_MOST = 3;
const REACH = 1;
const TRIES = 20;

const tilesBetween = (one: Position, other: Position): number =>
    one.level === other.level ? Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y)) : Number.POSITIVE_INFINITY;
const tilesTo = (at: Position): number => tilesBetween(at, FROM);
/** By the four that are recorded. */
export const comesDownIn = (tiles: number): number => Math.ceil(tiles * 0.6) - 11;

/** Somewhere open among the troops; none, once in a while, and it does not fire. */
const target = (instance: WorldInstance): Position | undefined => {
    const { x, y, within } = AIMS_AT;
    for (let tries = 0; tries < TRIES; tries++) {
        const at = new Position(randomBetween(x - within, x + within), randomBetween(y - within, y + within), 0);
        if (standable(at, instance)) {
            return at;
        }
    }
    return undefined;
};

const comesDown = (instance: WorldInstance, at: Position): void => {
    showsWhereItLands(instance, IMPACT, at);
    const about = [
        ...activeWorld.findNearbyNpcs(at, REACH * 2 + 1, instance.instanceId),
        ...activeWorld.findNearbyPlayers(at, REACH * 2 + 1, instance.instanceId),
    ];
    for (const actor of about) {
        if (tilesBetween(actor.position, at) <= REACH && !isDying(actor)) {
            dealDamage(actor, { damage: randomBetween(0, HURTS_AT_MOST), unowned: true });
        }
    }
};
const fires = async (montai: Npc): Promise<void> => {
    const { instance } = montai;
    const { object } = activeWorld.findObjectAtLocation(montai, CATAPULT.id, CATAPULT.at);
    const to = object && target(instance);
    if (!object || !to) {
        return;
    }
    instance.animateGameObject(object, CATAPULT.throws);
    const shot: Shot = { ...STONE, from: FROM, lands: FLIES_FOR + CYCLES_A_TILE * tilesTo(to) };
    throwsStone(instance, shot, to);
    const at = new Position(to.x - 1, to.y, 0);
    await schedule(comesDownIn(tilesTo(at)));
    comesDown(instance, at);
};

const works: npcInitActionHandler = async ({ npc }) => {
    try {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: FIRES_EVERY, pausable: true });
            // Nobody there to see it: the troops fall to one another alone
            if (activeWorld.findNearbyPlayers(npc.position, SEEN_FROM, npc.instance.instanceId).length) {
                void fires(npc);
            }
        }
    } catch {
        // He has left the world
    }
};

export default {
    pluginId: 'rs:montais_catapult',
    hooks: [{ type: 'npc_init', npcs: MONTAI, handler: works }],
} satisfies ContentPlugin;
