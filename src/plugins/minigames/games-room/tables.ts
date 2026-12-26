import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
import { GAMES_ROOM } from './games';

/** The tables of the Games Room on its lower floor and the two stools at each, as the 435 cache's map has them. */
const EMPTY_TABLE = 4651;
const STOOL = 4656;
/** The stool nobody sees, while somebody sits on it. */
const TAKEN_STOOL = 4657;
/** The object shape of the tables at the corners of their square, which stand askew. */
const ASKEW = 11;

/** Where one sits, and the other across, by the way the table is turned: west, north, east, south (Lost City 377, boardgames_table_setup). */
const SEATS = {
    straight: [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
    ],
    askew: [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
    ],
};

/** The four squares of twelve tables by their south-west corners, in the order they fill, and the twelve round from there. */
const SQUARES = [
    [2196, 4948],
    [2211, 4948],
    [2211, 4963],
    [2196, 4963],
];
const ROUND = [
    [0, 0],
    [3, 0],
    [5, 0],
    [8, 0],
    [8, 3],
    [8, 5],
    [8, 8],
    [5, 8],
    [3, 8],
    [0, 8],
    [0, 5],
    [0, 3],
];

export interface Table {
    table: LandscapeObject;
    stools: LandscapeObject[];
    seats: [Position, Position];
}

let tables: Table[] | undefined;

/**
 * UNVERIFIED (GR-2): which table is taken first, who sits where, and that everybody is seated downstairs, are Lost City 377's, which has the order as a
 * question. A film of 2006 or 2007 of two games begun one after the other would settle it.
 */
const allTables = (): Table[] => {
    if (!tables) {
        const { landscapeObjects } = filestore.regionStore.getLandscapeFile(GAMES_ROOM.x >> 6, GAMES_ROOM.y >> 6)!;
        const there = (id: number, x: number, y: number): LandscapeObject => {
            const object = landscapeObjects.find(each => each.objectId === id && each.x === x && each.y === y && each.level === 0);
            if (!object) {
                throw new Error(`The Games Room has no ${id} at ${x},${y}.`);
            }
            return object;
        };
        tables = SQUARES.flatMap(([west, south]) =>
            ROUND.map(([dx, dy]): Table => {
                const table = there(EMPTY_TABLE, west + dx, south + dy);
                const [sx, sy] = SEATS[table.type === ASKEW ? 'askew' : 'straight'][table.orientation & 3];
                const seats: Table['seats'] = [new Position(table.x + sx, table.y + sy, 0), new Position(table.x - sx, table.y - sy, 0)];
                return { table, seats, stools: seats.map(({ x, y }) => there(STOOL, x, y)) };
            }),
        );
    }
    return tables;
};

/** Whether a tile is one that a stool stands on: nobody can walk onto it. */
export const isSeat = (position: Position): boolean => allTables().some(({ seats }) => seats.some(seat => seat.equals(position)));
export const tableAt = ({ x, y }: { x: number; y: number }): Table | undefined =>
    allTables().find(({ table }) => table.x === x && table.y === y);

const taken = new WeakMap<WorldInstance, Set<Table>>();
const takenIn = (instance: WorldInstance): Set<Table> => {
    const inUse = taken.get(instance) ?? new Set<Table>();
    taken.set(instance, inUse);
    return inUse;
};

/** Sets a game on the first free table, which others can look on at; nothing if all are taken. */
export const takeTable = (instance: WorldInstance, withGame: number): Table | undefined => {
    const inUse = takenIn(instance);
    const free = allTables().find(each => !inUse.has(each));
    if (free) {
        inUse.add(free);
        instance.toggleGameObjects({ ...free.table, objectId: withGame }, free.table, false);
        free.stools.forEach(stool => instance.toggleGameObjects({ ...stool, objectId: TAKEN_STOOL }, stool, false));
    }
    return free;
};

/** Clears a table, and its stools are to be seen again. */
export const freeTable = (instance: WorldInstance, table: Table, withGame: number): void => {
    if (takenIn(instance).delete(table)) {
        instance.toggleGameObjects(table.table, { ...table.table, objectId: withGame }, true);
        table.stools.forEach(stool => instance.toggleGameObjects(stool, { ...stool, objectId: TAKEN_STOOL }, true));
    }
};
