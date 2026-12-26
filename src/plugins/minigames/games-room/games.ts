import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/**
 * The Burthorpe Games Room: its four games and where they are played, by the 435 cache's own windows and map (square 34_77) and by Lost City 377's
 * scripts for the two it has (minigames/boardgames). Jagex's page of it is article 1978, archived 2 November 2006.
 */
export type GameKey = 'draughts' | 'runelink' | 'runesquares' | 'runeversi';

export interface BoardGame {
    key: GameKey;
    name: string;
    /** Its place in the "Select Game" window. */
    place: number;
    /** The windows: what is agreed before it, and the player's rank in its own room. */
    options: number;
    rankOverlay: number;
    rankVarp: number;
    /** Its challenge room, on both floors: those of experience have the one above. */
    room: Area;
    /** Up to the room of the experienced, and down; and the door into it. */
    ladders: { up: number; down: number };
    door: number;
}

const room = (x: number, y: number): Area => ({ x, y, w: 8, h: 8 });

export const GAMES: Record<GameKey, BoardGame> = {
    draughts: {
        key: 'draughts',
        name: 'Draughts',
        place: 0,
        options: 33,
        rankOverlay: 34,
        rankVarp: 354,
        room: room(2192, 4936),
        ladders: { up: 4645, down: 4646 },
        door: 4636,
    },
    runelink: {
        key: 'runelink',
        name: 'Runelink',
        place: 1,
        options: 37,
        rankOverlay: 38,
        rankVarp: 353,
        room: room(2216, 4936),
        ladders: { up: 4643, down: 4644 },
        door: 4637,
    },
    runesquares: {
        key: 'runesquares',
        name: 'Runesquares',
        place: 2,
        options: 41,
        rankOverlay: 42,
        rankVarp: 648,
        room: room(2184, 4944),
        ladders: { up: 11200, down: 11201 },
        door: 11197,
    },
    runeversi: {
        key: 'runeversi',
        name: 'Runeversi',
        place: 3,
        options: 45,
        rankOverlay: 46,
        rankVarp: 649,
        room: room(2224, 4944),
        ladders: { up: 11198, down: 11199 },
        door: 11196,
    },
};
export const ALL_GAMES: readonly BoardGame[] = Object.values(GAMES);

/** The whole of it, both floors: where players may challenge each other. */
export const GAMES_ROOM: Area = { x: 2176, y: 4928, w: 64, h: 64 };
export const inGamesRoom = (position: Position): boolean => areaContains(GAMES_ROOM, position);
/** The game whose own room a tile is in. */
export const gameOfRoom = (position: Position): BoardGame | undefined => ALL_GAMES.find(({ room }) => areaContains(room, position));

/** How long a move may take: what is said of it, and the ticks. By their place in the options window. */
export const TIMES = [
    { said: '15 seconds', ticks: 25 },
    { said: '30 seconds', ticks: 50 },
    { said: '1 minute', ticks: 100 },
    { said: '2 minutes', ticks: 200 },
] as const;

/** The runes to play with, 1 to 12 in the options window: fire, water, earth, air, mind, body, nature, chaos, law, cosmic, blood, soul. */
export const PIECES = 12;
