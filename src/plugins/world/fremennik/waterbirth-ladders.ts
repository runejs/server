/** A tile, as `[x, y, level]`. */
export type Tile = readonly [x: number, y: number, level: number];

export interface Ladder {
    id: number;
    at: Tile;
    to: Tile;
}

const ladder = (id: number, at: Tile, to: Tile): Ladder => ({ id, at, to });

/**
 * The ladders of Waterbirth Island's dungeon, from the room behind its door-supports down to the Dagannoth Kings and back, where
 * each stands in the 435 map and where it sets the player down. These are recorded (OSRS, captures 86, 91, 1057, 1768, 1851, 1863 and
 * 3433).
 */
const RECORDED: Ladder[] = [
    ladder(10195, [1808, 4405, 3], [1810, 4405, 2]),
    ladder(10198, [1823, 4404, 2], [1826, 4404, 3]),
    ladder(10199, [1834, 4389, 3], [1834, 4387, 2]),
    ladder(10201, [1811, 4394, 2], [1810, 4393, 1]),
    ladder(10203, [1799, 4388, 1], [1799, 4385, 2]),
    ladder(10205, [1797, 4382, 2], [1797, 4382, 1]),
    ladder(10207, [1802, 4369, 1], [1800, 4369, 2]),
    ladder(10209, [1826, 4362, 2], [1828, 4362, 1]),
    ladder(10211, [1863, 4371, 1], [1863, 4374, 2]),
    ladder(10213, [1864, 4388, 2], [1864, 4390, 1]),
    ladder(10215, [1890, 4407, 1], [1890, 4409, 0]),
    ladder(10219, [1824, 4381, 2], [1824, 4378, 3]),
    ladder(10220, [1824, 4380, 3], [1824, 4382, 2]),
    ladder(10221, [1838, 4376, 3], [1838, 4374, 2]),
    ladder(10222, [1838, 4375, 2], [1838, 4378, 3]),
    ladder(10223, [1850, 4386, 2], [1850, 4387, 1]),
    ladder(10217, [1957, 4371, 0], [1957, 4374, 1]),
    ladder(10226, [1932, 4378, 1], [1932, 4380, 2]),
    ladder(10228, [1961, 4391, 2], [1961, 4393, 3]),
    ladder(10230, [1911, 4367, 0], [2900, 4449, 0]),
    // Capture 1856, ticks 3814 and 3821
    ladder(10229, [2899, 4449, 0], [1912, 4367, 0]),
];

/**
 * The other end of each, and the rooms to the east, which nobody recorded: two tiles beyond the partner going up and one going down,
 * as most of the recorded ones are, or the nearest tile to that one can stand on.
 *
 * UNVERIFIED (CW-73): these tiles, of which 10193's is 2009scape's. A recording or a film of each climbed would settle it.
 */
const BY_THE_RULE: Ladder[] = [
    ladder(10193, [1798, 4406, 3], [2545, 10143, 0]),
    ladder(10196, [1809, 4405, 2], [1806, 4405, 3]),
    ladder(10197, [1824, 4404, 3], [1822, 4404, 2]),
    ladder(10200, [1834, 4388, 2], [1834, 4391, 3]),
    ladder(10202, [1810, 4394, 1], [1813, 4394, 2]),
    ladder(10204, [1799, 4387, 2], [1799, 4389, 1]),
    ladder(10206, [1798, 4382, 1], [1795, 4382, 2]),
    ladder(10208, [1801, 4369, 2], [1803, 4369, 1]),
    ladder(10210, [1827, 4362, 1], [1824, 4362, 2]),
    ladder(10212, [1863, 4372, 2], [1863, 4370, 1]),
    ladder(10214, [1864, 4389, 1], [1864, 4386, 2]),
    ladder(10216, [1890, 4408, 0], [1890, 4406, 1]),
    ladder(10218, [1957, 4372, 1], [1957, 4370, 0]),
    ladder(10224, [1850, 4385, 1], [1850, 4388, 2]),
    ladder(10225, [1932, 4379, 2], [1932, 4377, 1]),
    ladder(10227, [1961, 4392, 3], [1960, 4391, 2]),
];

export const LADDERS: readonly Ladder[] = [...RECORDED, ...BY_THE_RULE];
