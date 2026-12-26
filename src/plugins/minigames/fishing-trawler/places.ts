import type { Area } from '@engine/world/map/area';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';

/**
 * Where the Fishing Trawler is, by the 435 cache's map and Lost City 377's configs (game_trawler). The boat is on the map four times: at Port Khazard's
 * pier, at sea dry, at sea with water in its hold, and as a wreck. The two at sea lie exactly {@link TO_FLOODED} tiles apart.
 */
const at = (x: number, y: number, level = 0): Position => new Position(x, y, level);

/** The boat at the pier, hold and deck. */
const PIER: Area[] = [0, 1].map(level => ({ x: 2669, y: 3166, w: 5, h: 17, level }));
/** The map squares of the two boats at sea and of the wreck, which have nothing else in them. */
const SQUARE = 64;
const square = (x: number, level: number): Area => ({ x: x * SQUARE, y: 75 * SQUARE, w: SQUARE, h: SQUARE, level });
const DRY = [0, 1].map(level => square(29, level));
const FLOODED = [0, 1].map(level => square(31, level));
const WRECK = [square(30, 0)];

const within =
    (areas: Area[]) =>
    ({ position }: { position: Position }): boolean =>
        areas.some(area => areaContains(area, position));
export const isAtThePier = within(PIER);
export const isInTheFlooded = within(FLOODED);
export const isOnBoard = within([...DRY, ...FLOODED]);
export const isByTheWreck = within(WRECK);
export const HOLD = 0;

export const TO_FLOODED = 128;
/** From either boat to the wreck between them. */
export const TO_WRECK = 64;

/** Where the trip begins, and where it ends in port and ashore: about these tiles. */
export const AMIDSHIPS = at(1889, 4825);
export const BY_MURPHY = at(2668, 3162);
export const WRECKED = at(1953, 4825);
export const ABOUT = 4;
/** South of Port Sarim, where a barrel brings one. */
export const ASHORE = at(3026, 3156);

/** The planks of the hull that leak, by where their south-west tile is in the dry boat. */
export const PLANKS: readonly { x: number; y: number }[] = [4826, 4823].flatMap(y =>
    Array.from({ length: 8 }, (_, along) => ({ x: 1885 + along, y })),
);
/** The two halves of the net, on the dry boat's deck. */
export const NETS: readonly { x: number; y: number }[] = [
    { x: 1880, y: 4826 },
    { x: 1880, y: 4819 },
];

export const Thing = {
    plank: 2177,
    leak: 2167,
    mended: 2168,
    nets: [2164, 2165],
    rippedNets: [2172, 2173],
    catch: 2166,
    ladderUp: 2174,
    ladderDown: 2175,
    barrels: [2159, 2160, 2161],
} as const;

/** Murphy on the dry boat, on the flooded one, and in the water. */
export const Murphy = { ashore: 'rs:murphy', dry: 'rs:murphy:464', flooded: 'rs:murphy:465', wrecked: 'rs:murphy:466' } as const;
