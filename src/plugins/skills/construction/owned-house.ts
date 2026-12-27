import type { Player } from '@engine/world/actor/player/player';
import { type RoomKind, SIDES, hasDoorway, opposite, rooms } from './rooms';

/**
 * A player's house as it is kept: in its owner's own save, with their coins, their pack and their experience, so that one write has both the planks
 * gone and the chair there, or neither. A piece is kept by what it is, not by its object's number.
 */
export interface OwnedRoom {
    kind: string;
    /** Where it is, in rooms east and north of the garden the house began with. */
    x: number;
    y: number;
    level: number;
    /** Quarter turns to the right. */
    turn: number;
    /** What is built on each of its spots, by their keys. */
    pieces: Record<string, string>;
    /** Where the portals on its spots lead. */
    directed?: Record<string, string>;
    /** What is kept in them: by the spot, each line of its list, and the items of it. */
    kept?: Record<string, Record<string, string[]>>;
}

export interface OwnedHouse {
    town: string;
    style: string;
    rooms: OwnedRoom[];
    locked?: boolean;
    servant?: HiredServant;
    /** The coins in the games room's chest. */
    prize?: number;
    /** And in the treasure room's. */
    treasure?: number;
}

/** Who works in a house, and what they carry for its owner: kept with it, so that nothing they carry is lost with a trip that is cut short. */
export interface HiredServant {
    kind: string;
    /** Trips since they were last paid. */
    trips: number;
    /** Whether they stay by the portal and greet who comes in. */
    greets?: boolean;
    carrying?: { item: string; amount: number };
    /** The last thing they were sent for. */
    last?: { to: 'bank' | 'sawmill'; item: string };
}

const KEY = 'house';

export const houseOf = (player: Player): OwnedHouse | undefined => player.savedMetadata[KEY];

/**
 * The house as it is sold: "just a garden and one room" (Jagex's manual, article 2556, 1 November 2006), the portal in the garden, and the
 * parlour north of it, as a house of two rooms is recorded (OSRS, cap1102 tick 10799).
 */
export const giveHouse = (player: Player): void => {
    player.savedMetadata[KEY] = {
        town: 'rimmington',
        style: 'basic_wood',
        rooms: [
            { kind: 'garden', x: 0, y: 0, level: 0, turn: 1, pieces: { centrepiece: 'exit_portal' } },
            { kind: 'parlour', x: 0, y: 1, level: 0, turn: 0, pieces: {} },
        ],
    } satisfies OwnedHouse;
};

export interface Place {
    x: number;
    y: number;
    /** Nought is the ground floor, one the floor above it, and one below it the dungeon. */
    level: number;
}

/** The plane of the world a house's ground floor is on, with the dungeon on the one below (OSRS, rsprox 2752, 2904). */
export const GROUND_PLANE = 1;
export const planeOf = ({ level }: Pick<Place, 'level'>): number => level + GROUND_PLANE;

/** "There is a limit of 20 rooms" (Jagex's manual, article 2578, 2 November 2006); more came with levels on 9 July 2007. */
export const MOST_ROOMS = 20;

/**
 * How many rooms a house may be long and wide, by Construction level.
 *
 * UNVERIFIED (MF-110): 2009scape's and OSRS's; the manual of November 2006 speaks of the 20 rooms alone, and the update of July 2007 raised only
 * those. A film of 2006 of a house of a low level, or of a room refused for this, would settle it.
 */
const WIDEST: [level: number, rooms: number][] = [
    [60, 7],
    [45, 6],
    [30, 5],
    [15, 4],
    [1, 3],
];
export const widestAt = (level: number): number => WIDEST.find(([from]) => level >= from)![1];

/** The step to the room on a side. */
const STEPS = [
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
];
export const beyond = ({ x, y, level }: Place, side: number): Place => ({ x: x + STEPS[side].x, y: y + STEPS[side].y, level });

/** Whether anything is kept in a room's furniture, or on one spot of it. */
export const keepsAnything = ({ kept = {} }: OwnedRoom, spot?: string): boolean =>
    Object.entries(kept).some(([key, lines]) => (spot === undefined || key === spot) && Object.keys(lines).length > 0);

export const roomAt = (house: OwnedHouse, { x, y, level }: Place): OwnedRoom | undefined =>
    house.rooms.find(room => room.x === x && room.y === y && room.level === level);

export const THRONE_ROOM = 'throne_room';
export const OUBLIETTE = 'oubliette';
/** The room at the other end of a throne room's trapdoor, or of the ladder under it: none where there is another below or above. */
export const throughHatch = (house: OwnedHouse, { kind, ...place }: OwnedRoom): OwnedRoom | undefined => {
    const [by, wanted] = kind === THRONE_ROOM ? [-1, OUBLIETTE] : [1, THRONE_ROOM];
    const other = kind === THRONE_ROOM || kind === OUBLIETTE ? roomAt(house, { ...place, level: place.level + by }) : undefined;
    return other?.kind === wanted ? other : undefined;
};

export const kindOf = ({ kind }: OwnedRoom): RoomKind => rooms.get(kind)!;

/** Whether a room there would leave the house no longer and no wider than may be. */
export const fitsThePlot = ({ rooms }: OwnedHouse, { x, y }: Place, widest: number): boolean => {
    const span = (all: number[]): number => Math.max(...all) - Math.min(...all) + 1;
    return span([x, ...rooms.map(room => room.x)]) <= widest && span([y, ...rooms.map(room => room.y)]) <= widest;
};

/** The ways a room may be turned that is built through a doorway on this side of the one it is built from: those that have a doorway to meet it. */
export const turnsThatMeet = (kind: RoomKind, side: number): number[] =>
    Array.from({ length: SIDES }, (_, turn) => turn).filter(turn => hasDoorway(kind, turn, opposite(side)));

export const exitPortals = ({ rooms }: OwnedHouse): number =>
    rooms.reduce((count, { pieces }) => count + Object.values(pieces).filter(piece => piece === 'exit_portal').length, 0);

/** The spot whose piece rooms share that lie one above the other: a flight of stairs. */
export const STAIRS = 'stairs';

/** The stairs that lead both up and down where they stand; any others leave a hall one way alone. */
const BOTH_WAYS = ['spiral_staircase', 'marble_spiral'];

/**
 * The rooms one flight of stairs goes through, from the top down: halls one above the other that are turned the same way, and the dungeon's stairs under
 * them. A hall with another above it leads on down only by a spiral.
 */
export const flightThrough = (house: OwnedHouse, room: OwnedRoom, stairs: string | undefined = room.pieces[STAIRS]): OwnedRoom[] => {
    const hasStairs = (one: OwnedRoom): boolean => kindOf(one).spots.some(({ key }) => key === STAIRS);
    if (!hasStairs(room)) {
        return [];
    }
    const joined = (level: number): OwnedRoom[] => {
        const other = level === room.level ? room : roomAt(house, { ...room, level });
        return other && hasStairs(other) && other.turn === room.turn ? [other] : [];
    };
    const [above, ground, below] = [1, 0, -1].map(joined);
    if (!ground.length) {
        return [room];
    }
    if (above.length && below.length && !BOTH_WAYS.includes(stairs ?? '')) {
        return room.level < 0 ? below : [...above, ...ground];
    }
    return [...above, ...ground, ...below];
};

/** Whether a room's stairs lead down and nowhere else, which has other steps and a hole in the floor. */
export const leadsDown = (house: OwnedHouse, room: OwnedRoom): boolean => {
    const flight = flightThrough(house, room);
    return room.level > 0 || (flight[0] === room && flight.length > 1 && !BOTH_WAYS.includes(room.pieces[STAIRS] ?? ''));
};
