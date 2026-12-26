import { findObject } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { objectIds } from '@engine/world/config/object-ids';
import { objectFootprint } from '@engine/world/map/object-footprint';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import * as data from '../../../../data/config/firemaking.json';
import type { Burnable } from './types';

/** Lost City's 100 + random(100): how long a fire burns, in ticks. Recorded (OSRS), 9,000 of them burn 99 to 198. */
const FIRE_MIN_TICKS = standsFor(100);
const FIRE_MAX_TICKS = standsFor(199);
/** How long a fire's ashes lie: OSRS's (215 recorded, each gone 49 ticks after it came). */
// UNVERIFIED (CW-59): Lost City 377 has 100. A film of 2006 with ashes from first to last would settle which it was then.
export const ASHES_TICKS = 50;

/** Whether an object can be used (2004Scape's LocType.active: it has an option). */
const active = (object: LandscapeObject): boolean => {
    const config = findObject(object.objectId);
    return !!config && (config.hasOptions || (config.options ?? []).some(option => !!option));
};

const covers = (object: LandscapeObject, tile: Position): boolean => {
    const { x, y, width, height } = objectFootprint(object);
    return tile.x >= x && tile.x < x + width && tile.y >= y && tile.y < y + height;
};

/**
 * 2004Scape's map_locaddunsafe: an object that can be used stands on the tile, its own or a big one reaching over from
 * the chunks to the south and west; a closed wall that cannot be used does not count.
 */
const usableObjectOn = (player: Player, tile: Position): boolean => {
    const mods = player.instance.getTileModifications(tile).mods;
    if (mods.spawnedObjects.some(object => object.level === tile.level && active(object) && covers(object, tile))) {
        return true;
    }
    for (const [dx, dy] of [
        [0, 0],
        [-8, 0],
        [0, -8],
        [-8, -8],
    ]) {
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(tile.x + dx, tile.y + dy, tile.level));
        for (const object of chunk.filestoreLandscapeObjects.values()) {
            if (object.level !== tile.level || !active(object) || !covers(object, tile)) {
                continue;
            }
            const hidden = player.instance
                .getTileModifications(new Position(object.x, object.y, object.level))
                .mods.hiddenObjects.some(each => each.objectId === object.objectId && each.x === object.x && each.y === object.y);
            if (!hidden) {
                return true;
            }
        }
    }
    return false;
};

const inBank = (tile: Position): boolean =>
    data.bankZones.some(
        ({ from, to }) =>
            tile.x >= Math.min(from[0], to[0]) &&
            tile.x <= Math.max(from[0], to[0]) &&
            tile.y >= Math.min(from[1], to[1]) &&
            tile.y <= Math.max(from[1], to[1]) &&
            tile.level >= Math.min(from[2], to[2]) &&
            tile.level <= Math.max(from[2], to[2]),
    );

/**
 * 2004Scape's area_allow_loc_add: no usable object on the tile, the tile open, and no bank around it (Lost City's
 * bank_zones).
 */
export const canLightFireAt = (player: Player, tile: Position): boolean =>
    !usableObjectOn(player, tile) && canStandAt(player.instance, tile) && !inBank(tile);

/**
 * The step off the logs, the moment the fire catches: west, else east, south or north, as the way lies open; nowhere
 * if none is (2004Scape's push_player; OSRS walks it, recorded).
 */
export const stepOffTheLogs = (player: Player): void => {
    player.playAnimation(null);
    for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
    ]) {
        if (player.walkingQueue.moveIfAble(dx, dy)) {
            return;
        }
    }
};

/** What burns in a fire of its own, the bones of a jogre: its line, how long it burns, and what lies there after. */
export const burnItsOwnWay = (
    player: Player,
    tile: Position,
    { whatBurns, fire, ticks, leaves }: NonNullable<Burnable['burnsAs']>,
): void => {
    player.sendMessage(`The fire catches and the ${whatBurns} begin to burn.`);
    burn(player, tile, fire, randomBetween(...ticks), { itemId: gameId(leaves.item), lies: leaves.ticks });
};

/** The fire, and in the tick after it is gone what is left of it, for everyone. */
const burn = (player: Player, tile: Position, fireId: number, ticks: number, { itemId, lies }: { itemId: number; lies: number }): void => {
    const fire: LandscapeObject = { objectId: fireId, x: tile.x, y: tile.y, level: tile.level, type: 10, orientation: 1 };
    player.playSound('rs:sound/fire_lit');
    player.face(tile, false);
    void player.instance.spawnTemporaryGameObject(fire, tile, ticks).then(async () => {
        await schedule(1);
        player.instance.spawnWorldItem({ itemId, amount: 1 }, tile, { expires: lies });
    });
};

/**
 * The fire on the logs' tile, 'The fire catches and the logs begin to burn.' and fire_lit; it burns 99 to 198 ticks,
 * and leaves ashes for everyone the tick after, as recorded (OSRS, 215 fires), for 50 (Lost City's firemaking_success; the line and sound a tick after the step, as
 * recorded).
 */
export const lightFire = (player: Player, tile: Position, fireId: number = objectIds.fire): void => {
    player.sendMessage('The fire catches and the logs begin to burn.');
    burn(player, tile, fireId, randomBetween(FIRE_MIN_TICKS, FIRE_MAX_TICKS), { itemId: gameId('rs:ashes'), lies: ASHES_TICKS });
};
