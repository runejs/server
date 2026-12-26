import type { MapPiece } from '@engine/world/map/composed-map';
import { type OwnedHouse, type Place, beyond, kindOf, roomAt } from './owned-house';
import { SIDES } from './rooms';

/**
 * The roofs of a house: above every room with walls that has no other room on it, while building too. A garden has none, nor has the dungeon.
 *
 * Which piece goes where is recorded: over 800 roofs in 46 recordings of houses (OSRS, rsprox 425 to 2908), whose maps are put together from the same pieces the
 * 435's has beside the rooms. It goes by the sides with another roof beside it on the same floor, and by nothing else: the eight that differ are one spot of
 * one house, beside a room of a later year. None is recorded between two roofs from west to east alone: it lies as one that has either of them.
 *
 * UNVERIFIED (MF-169): that a house of October 2006 had them. The cache has every piece, for every style; the two films of 2006 that see rooms from a garden show
 * none, but one of them draws none over Falador either. Kept (coordinator, 26 December 2026); a film in high
 * detail of a house from its garden would settle it.
 */
type Shape = Pick<MapPiece, 'turn'> & { from: { x: number; y: number } };

/** Two gables, three and four. */
const TWO_WAYS = { x: 1864, y: 5072 };
const THREE_WAYS = { x: 1880, y: 5072 };
const FOUR_WAYS = { x: 1896, y: 5072 };

/** By the sides with a roof beside it: west, north, east, south. */
const SHAPES: Record<string, Shape> = {
    '....': { from: TWO_WAYS, turn: 0 },
    '.n..': { from: TWO_WAYS, turn: 0 },
    '...s': { from: TWO_WAYS, turn: 0 },
    '.n.s': { from: TWO_WAYS, turn: 0 },
    'w...': { from: TWO_WAYS, turn: 1 },
    '..e.': { from: TWO_WAYS, turn: 1 },
    'w.e.': { from: TWO_WAYS, turn: 1 },
    '.ne.': { from: THREE_WAYS, turn: 0 },
    '..es': { from: THREE_WAYS, turn: 0 },
    '.nes': { from: THREE_WAYS, turn: 0 },
    'w.es': { from: THREE_WAYS, turn: 1 },
    'wn..': { from: THREE_WAYS, turn: 2 },
    'w..s': { from: THREE_WAYS, turn: 2 },
    'wn.s': { from: THREE_WAYS, turn: 2 },
    'wne.': { from: THREE_WAYS, turn: 3 },
    wnes: { from: FOUR_WAYS, turn: 0 },
};

/** Whether a place has a roof in it: the one above a top room. */
const isRoofed = (house: OwnedHouse, place: Place): boolean => {
    const under = place.level > 0 ? roomAt(house, { ...place, level: place.level - 1 }) : undefined;
    return under !== undefined && !kindOf(under).open && !roomAt(house, place);
};

/** The roof over a room, and how it is turned, if it has one. */
export const roofOver = (house: OwnedHouse, room: Place): Shape | undefined => {
    const place = { x: room.x, y: room.y, level: room.level + 1 };
    if (!isRoofed(house, place)) {
        return undefined;
    }
    const beside = Array.from({ length: SIDES }, (_, side) => (isRoofed(house, beyond(place, side)) ? 'wnes'[side] : '.'));
    return SHAPES[beside.join('')];
};
