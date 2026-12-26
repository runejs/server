import type { Position } from '@engine/world/position';

/** Which way a cocoon opens. */
export type Way = 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';

export interface Cocoon {
    x: number;
    y: number;
    /** As the map has it turned. */
    orientation: number;
    opens: Way;
}

const cocoon = (x: number, y: number, orientation: number): Cocoon => ({
    x,
    y,
    orientation,
    opens: (['WEST', 'NORTH', 'EAST', 'SOUTH'] as const)[orientation],
});

/**
 * The thirteen cocoons of the Queen's chamber (object 3833), in the order in which those near her burst: recorded for the first eight, which
 * come one after another in it every time. The last five are too far from where anybody has fought her on record.
 */
export const COCOONS: Cocoon[] = [
    cocoon(3480, 9481, 1),
    cocoon(3477, 9481, 1),
    cocoon(3464, 9495, 2),
    cocoon(3472, 9508, 2),
    cocoon(3486, 9498, 3),
    cocoon(3482, 9502, 0),
    cocoon(3490, 9502, 2),
    cocoon(3486, 9506, 1),
    cocoon(3486, 9518, 3),
    cocoon(3488, 9518, 3),
    cocoon(3493, 9483, 1),
    cocoon(3502, 9501, 0),
    cocoon(3502, 9504, 0),
];

/** From her own tile, the south-western of her twenty-five, to theirs: 65 of 66 times recorded all of these burst and no other. */
const REACH = 9;

/** The cocoons that burst when a blow at a Queen who stands there sets them off, in their order. */
export const cocoonsNear = ({ x, y }: Pick<Position, 'x' | 'y'>): Cocoon[] =>
    COCOONS.filter(each => Math.max(Math.abs(each.x - x), Math.abs(each.y - y)) <= REACH);
