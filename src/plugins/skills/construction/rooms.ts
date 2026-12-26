import type { SkillName } from '@engine/world/actor/skills';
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
    /** What stands there once it is built, in place of the hotspots of the spot, in their order: {@link NOTHING} where this piece has nothing. */
    objects: number[];
    /** What hangs there instead, for curtains, on a wall that another room is behind. */
    inside?: number;
    /** Whom an icon makes the chapel it hangs in. */
    god?: string;
    /** What stands there instead, in a chapel of that god's, or in a frame directed there. */
    looks?: Record<string, number[]>;
    /** What stands there instead, but while the house is being built: a trap nobody sees (poh_trap_1_hidden). */
    lived?: number[];
    /** Who it is once challenge mode is on: a dungeon's guard. */
    npc?: string;
    /** What it is while it stands open: a trapdoor. */
    open?: number;
    /** What it is while it burns: the lamps of a chapel are lit one by one. */
    lit?: number;
    /** Levels in other skills it takes, and experience it gives there. */
    needs?: Partial<Record<SkillName, number>>;
    also?: Partial<Record<SkillName, number>>;
    /** The piece it is made from, in its place. */
    upgradeOf?: string;
    /** The item it is when made at a workbench, to be put up elsewhere. */
    flatpack?: string;
    /** What comes back to the pack when it is taken out: things on show. */
    returned?: string[];
}

/** In place of an object: a balance beam takes four tiles of those a boxing ring fills. */
export const NOTHING = -1;

/** All it may be seen as. */
export const looksOf = ({ objects, inside, looks = {}, lived = [], open, lit }: Piece): number[] => [
    ...objects.filter(id => id !== NOTHING),
    ...lived,
    ...Object.values(looks).flat(),
    ...[inside, open, lit].filter(id => id !== undefined),
];

/** How it is built, which the player's movements show: at table height, on the floor, high against a wall, planted, or called up in a dungeon. */
export type Way = 'middle' | 'floor' | 'wall' | 'plant' | 'summon';

/** A place to build on. Everything of a kind in the room is one: eight curtains, two bookcases, a rug of sixteen parts. */
export interface Spot {
    key: string;
    hotspots: number[];
    way: Way;
    pieces: Piece[];
    /** Another spot in the same place, which must be empty: a rug where the stairs would be. */
    instead?: string;
    /** The spot it is walled in by, which must be built first, and through which it is built and emptied from then on: an oubliette's cage. */
    within?: string;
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
    /** And of the same room where its stairs lead down. */
    top?: { x: number; y: number };
    /** The sides with a doorway, as the map has the room (west 0, north 1, east 2, south 3). */
    doors: number[];
    /** Under the sky: a garden has no walls. */
    open: boolean;
    /** A room of the dungeon, and of no floor above it. */
    below: boolean;
    /** A house has only one of it. */
    only?: boolean;
    spots: Spot[];
    /** Hotspots there is nothing to build on yet, which are not shown. */
    waiting: number[];
}

/** A room as the file has it: its corners as pairs, its spots by key with the set of pieces that goes there. */
type RoomData = Omit<RoomKind, 'key' | 'from' | 'top' | 'spots' | 'open' | 'below' | 'waiting'> &
    Partial<Pick<RoomKind, 'open' | 'below' | 'waiting'>> & {
        from: [number, number];
        top?: [number, number];
        spots: Record<string, { set: string } & Pick<Spot, 'hotspots' | 'instead' | 'within'>>;
    };

export const rooms = new Map<string, RoomKind>(
    Object.entries(data.rooms as unknown as Record<string, RoomData>).map(([key, { from, top, spots, ...room }]) => [
        key,
        {
            open: false,
            below: false,
            waiting: [],
            ...room,
            key,
            from: { x: from[0], y: from[1] },
            ...(top ? { top: { x: top[0], y: top[1] } } : {}),
            spots: Object.entries(spots).map(([spot, { set, ...where }]) => ({
                key: spot,
                ...where,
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

/** The objects of every piece that may be on the spots with these keys, in whichever room, in the order of the menu. */
export const piecesOf = (room: string, spot: string): Piece[] => rooms.get(room)?.spots.find(({ key }) => key === spot)?.pieces ?? [];

/** The corner of a room in the game's map, by whether its stairs lead down. */
export const mapCornerOf = ({ from, top }: RoomKind, leadsDown: boolean): { x: number; y: number } => (leadsDown && top ? top : from);
