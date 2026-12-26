import type { Area } from '@engine/world/map/area';
import { areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/**
 * Treus Dayth's room, and what strikes in it: four cranes, seven carts on seven stretches of rail, and pickaxes everywhere else. What strikes
 * goes by the tile the player stands on. hauntedmine_boss_ghost.rs2's tiles.
 */
const area = (x0: number, y0: number, x1: number, y1: number): Area => ({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, level: 0 });

/** Where he can reach, and the space before the door, where he lets the player be. */
export const ROOM = area(2775, 4439, 2798, 4470);
export const BY_THE_DOOR = area(2799, 4451, 2807, 4460);

/** Each crane by its south-west tile; it is three by three. */
export const CRANES = [
    { x: 2793, y: 4458 },
    { x: 2787, y: 4451 },
    { x: 2787, y: 4446 },
    { x: 2782, y: 4458 },
] as const;
const CRANE_SIZE = 3;

export interface Rail {
    on: Area;
    from: readonly [number, number];
    to: readonly [number, number];
}
/** The rails, from end to end, and how far the cart on them goes, in the order Lost City asks. */
export const RAILS: Rail[] = [
    { on: area(2782, 4456, 2784, 4456), from: [2783, 4456], to: [2784, 4456] },
    { on: area(2783, 4446, 2783, 4453), from: [2783, 4446], to: [2783, 4453] },
    { on: area(2785, 4447, 2785, 4452), from: [2785, 4447], to: [2785, 4452] },
    { on: area(2791, 4447, 2791, 4452), from: [2791, 4447], to: [2791, 4452] },
    // Lost City ends it at 4453. A cart stands on 4454 in recording 1768 (t5885), and in our map the straight rail goes that far
    { on: area(2793, 4446, 2793, 4454), from: [2793, 4446], to: [2793, 4454] },
    { on: area(2791, 4456, 2794, 4456), from: [2792, 4456], to: [2794, 4456] },
    { on: area(2781, 4462, 2795, 4462), from: [2781, 4462], to: [2795, 4462] },
];

/** Beside a crane, and not at its corners. */
const reachesFrom = ({ x, y }: { x: number; y: number }, at: Position): boolean => {
    const [dx, dy] = [at.x - x, at.y - y];
    const within = (n: number, by: number): boolean => n >= -by && n < CRANE_SIZE + by;
    return (within(dx, 0) && within(dy, 1)) || (within(dx, 1) && within(dy, 0));
};

export type Strikes = { by: 'crane'; crane: (typeof CRANES)[number] } | { by: 'cart'; rail: (typeof RAILS)[number] } | { by: 'pickaxe' };

/** What strikes at somebody who stands there: the rails before the cranes, and a pickaxe where neither is. */
export const whatStrikesAt = (at: Position): Strikes => {
    const rail = RAILS.find(({ on }) => areaContains(on, at));
    if (rail) {
        return { by: 'cart', rail };
    }
    const crane = CRANES.find(each => reachesFrom(each, at));
    return crane ? { by: 'crane', crane } : { by: 'pickaxe' };
};

type Tile = readonly [x: number, y: number];
/** The middle of the room, which he always passes. */
export const MIDDLE: Tile = [2788, 4456];

/**
 * The six places he comes back at, with his way there from the middle, a waypoint a tick; the way in is the same, backwards. Where Lost City
 * draws the last tile out of a few, the one of the recording, or the first.
 */
export const CORNERS: readonly (readonly Tile[])[] = [
    [
        [2790, 4455],
        [2792, 4453],
        [2794, 4451],
    ],
    [
        [2790, 4457],
        [2792, 4458],
        [2794, 4459],
        [2796, 4459],
        [2796, 4460],
    ],
    [
        [2788, 4458],
        [2788, 4460],
        [2788, 4462],
        [2788, 4463],
    ],
    [
        [2786, 4456],
        [2784, 4457],
        [2782, 4458],
        [2781, 4459],
        [2780, 4460],
    ],
    [
        [2786, 4456],
        [2784, 4456],
        [2782, 4456],
        [2780, 4454],
    ],
    [
        [2788, 4454],
        [2788, 4452],
        [2788, 4451],
        [2788, 4449],
        [2788, 4447],
        [2787, 4445],
        [2787, 4443],
    ],
];
/** Where he goes the first time he fades. */
export const FIRST_CORNER = 3;

/** The three he may come back at from one: neither that one nor its neighbours. */
export const cornersFrom = (corner: number): number[] => [2, 3, 4].map(further => (corner + further) % CORNERS.length);
