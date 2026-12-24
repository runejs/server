import { WNES } from '@engine/world/direction';
import * as data from '../../../../data/config/construction.json';

/**
 * The rooms a house is made of, the places in them to build on (hotspots), and the pieces that go there: data/config/construction.json,
 * with its sources.
 */
export interface Piece {
    key: string;
    /** The item that is its picture in the menu, and has its name. */
    icon: string;
    level: number;
    xp: number;
    /** What it takes, by item key; nails are of any metal. */
    materials: Record<string, number>;
    nails?: number;
    /** What stands there once it is built, in place of the hotspots of the spot, in their order. */
    objects: number[];
    /** What hangs there instead, for curtains, on a wall that another room is behind. */
    inside?: number;
}

/** All it may be seen as. */
export const looksOf = ({ objects, inside }: Piece): number[] => (inside === undefined ? objects : [...objects, inside]);

/** How it is built, which the player's movements show: at table height, on the floor, high against a wall, or planted. */
export type Way = 'middle' | 'floor' | 'wall' | 'plant';

/** A place to build on. Everything of a kind in the room is one: eight curtains, two bookcases, a rug of sixteen parts. */
export interface Spot {
    key: string;
    hotspots: number[];
    way: Way;
    pieces: Piece[];
}

export interface RoomKind {
    key: string;
    name: string;
    level: number;
    cost: number;
    /** Its button on the room menu. */
    button: number;
    /** The corner of the room in the game's map. */
    from: { x: number; y: number };
    /** The sides with a doorway, as the map has the room (west 0, north 1, east 2, south 3). */
    doors: number[];
    /** Under the sky: a garden has no walls. */
    open: boolean;
    spots: Spot[];
    /** Hotspots there is nothing to build on yet, which are not shown. */
    waiting: number[];
}

export const rooms = new Map<string, RoomKind>(
    Object.entries(data.rooms).map(([key, { from, spots, ...room }]) => [
        key,
        {
            open: false,
            waiting: [],
            ...room,
            key,
            from: { x: from[0], y: from[1] },
            spots: Object.entries(spots).map(([spot, { set, hotspots }]) => ({
                key: spot,
                hotspots,
                ...(data.sets[set as keyof typeof data.sets] as { way: Way; pieces: Piece[] }),
            })),
        },
    ]),
);

/** The sides of a room, by the turn of an object on its wall there. */
export const SIDES = WNES.length;
export const opposite = (side: number): number => (side + 2) % SIDES;

/** Whether a room, turned so many quarters to the right, has a doorway on this side. */
export const hasDoorway = ({ doors }: RoomKind, turn: number, side: number): boolean => doors.includes((side - turn + SIDES) % SIDES);

export const spotOf = (room: RoomKind, hotspot: number): Spot | undefined => room.spots.find(({ hotspots }) => hotspots.includes(hotspot));

/** The spot a built object stands on, and the piece it is. */
export const builtAs = (room: RoomKind, objectId: number): { spot: Spot; piece: Piece } | undefined => {
    for (const spot of room.spots) {
        const piece = spot.pieces.find(piece => looksOf(piece).includes(objectId));
        if (piece) {
            return { spot, piece };
        }
    }
    return undefined;
};

/** The objects of every piece that may be on the spots with these keys, in whichever room, in the order of the menu. */
export const piecesOf = (room: string, spot: string): Piece[] => rooms.get(room)?.spots.find(({ key }) => key === spot)?.pieces ?? [];
