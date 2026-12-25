import { findObject } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { ObjectUser } from './object-user';

/**
 * For the scenes of the ways up and down: climbs every staircase, ladder or trapdoor given, from every side a player can use
 * it from, and climbs back from wherever that lands. One that leads nowhere, onto no ground, or where a player is left with
 * no way back is named in the result, and so is a kind the client never offers to the mouse.
 */

export interface Area {
    west: number;
    east: number;
    south: number;
    north: number;
}

/** How far from a landing its way back may stand. */
const BACK_WITHIN = 4;
/** How far from the way they took a player may come out again. */
const HOME_WITHIN = 6;
/** A player who has not moved for this long is done: longer than any climb's delays (arriving, the script's own, the reach). */
const STILL_TICKS = 5;
/** Nobody walks to a way for longer. */
const LONGEST_TICKS = 40;
const UP = /^(climb|walk)-up$/;
const DOWN = /^(climb|walk)-down$/;

const nameOf = ({ objectId, x, y, level }: LandscapeObject) => `${objectId} at ${x},${y},${level}`;

interface Tile {
    x: number;
    y: number;
}

const distance = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const objectsIn = ({ west, east, south, north }: Area, level: number): LandscapeObject[] => {
    const found = new Map<string, LandscapeObject>();
    for (let x = west; x < east + 8; x += 8) {
        for (let y = south; y < north + 8; y += 8) {
            const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x, y, level));
            for (const object of chunk.filestoreLandscapeObjects.values()) {
                if (object.x >= west && object.x <= east && object.y >= south && object.y <= north) {
                    found.set(nameOf(object), object);
                }
            }
        }
    }
    return [...found.values()];
};

/** Every object of these ids the map has in the area, on any floor. */
export const placedIn = (area: Area, ids: readonly number[]): LandscapeObject[] =>
    [0, 1, 2, 3].flatMap(level => objectsIn(area, level).filter(({ objectId }) => ids.includes(objectId)));

const optionOf = ({ objectId }: LandscapeObject, way: RegExp): string | undefined =>
    findObject(objectId)
        ?.options?.find(option => way.test((option ?? '').toLowerCase()))
        ?.toLowerCase();

/** The object's longer side, however it is turned. */
const sizeOf = ({ objectId }: LandscapeObject): number => {
    const rendering = findObject(objectId)?.rendering;
    return Math.max(rendering?.sizeX || 1, rendering?.sizeY || 1);
};

export const thereAndBack = async (
    scene: Scene,
    player: PlayerChannel,
    time: Lockstep,
    objects: readonly LandscapeObject[],
): Promise<string[]> => {
    const objectUser = new ObjectUser(scene, player, time);
    const self = () => scene.world.findPlayer(scene.username)!;
    const wrong: string[] = [];
    const use = async (object: LandscapeObject, option: string) => {
        await objectUser.use(object, option);
        // Until they are through, or stand still: a climb still under way would carry the next try off
        for (let still = 0, ticks = 0; still < STILL_TICKS && ticks < LONGEST_TICKS; ticks++) {
            const before = self().position.copy();
            await time.advance(1);
            still = self().position.equals(before) ? still + 1 : 0;
        }
    };

    for (const object of objects) {
        const up = optionOf(object, UP);
        const option = up ?? optionOf(object, DOWN);
        if (!option) {
            wrong.push(`${nameOf(object)} is no way up or down`);
            continue;
        }
        let used = 0;
        const size = sizeOf(object);
        for (let dx = -1; dx <= size; dx++) {
            for (let dy = -1; dy <= size; dy++) {
                const from = new Position(object.x + dx, object.y + dy, object.level);
                if (!canStandAt(self().instance, from)) {
                    continue;
                }
                self().teleport(from);
                await time.advance(1);
                await use(object, option);
                const { x, y, level } = self().position;
                // Not to be reached from there: another room, or a wall between
                if (level === from.level && Math.abs(y - from.y) < 1000) {
                    continue;
                }
                used++;
                const landed = `${nameOf(object)} from ${from.x},${from.y} lands on ${x},${y},${level}`;
                if (!canStandAt(self().instance, self().position)) {
                    wrong.push(`${landed}, no ground`);
                    continue;
                }
                const around = { west: x - BACK_WITHIN, east: x + BACK_WITHIN, south: y - BACK_WITHIN, north: y + BACK_WITHIN };
                const landing = self().position.copy();
                const waysBack = objectsIn(around, level)
                    .filter(back => optionOf(back, up ? DOWN : UP))
                    .sort((a, b) => distance(a, landing) - distance(b, landing));
                let home = false;
                for (const back of waysBack) {
                    self().teleport(landing.copy());
                    await time.advance(1);
                    await use(back, optionOf(back, up ? DOWN : UP)!);
                    home = self().position.level === from.level && distance(object, self().position) <= HOME_WITHIN;
                    if (home) {
                        break;
                    }
                }
                if (!home) {
                    wrong.push(`${landed}, with no way back`);
                }
            }
        }
        if (used === 0) {
            wrong.push(`${nameOf(object)} leads nowhere`);
        }
    }
    return [...wrong, ...objectUser.neverClicked.map(kind => `${kind} is not offered to the mouse`)];
};
