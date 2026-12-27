/**
 * The eight chambers of the pyramid of Jalsavrah, as the 435's own map has them (square 30_69, all on its lowest floor). Each has a stretch of spears one
 * comes in by, thirteen urns (the third twelve), a chest, a sarcophagus and four doors onward, of which one is the way. One arrives by OSRS recordings
 * 1857, 552, 549 and 1843, 48 games in this order.
 */
export interface Chamber {
    arrive: [x: number, y: number];
    /** Which way the spears lie from there, and the chamber behind them. */
    through: [dx: -1 | 0 | 1, dy: -1 | 0 | 1];
    sarcophagus: [x: number, y: number];
    chest: [x: number, y: number];
    doors: [x: number, y: number][];
}

export const CHAMBERS: readonly Chamber[] = [
    {
        arrive: [1927, 4477],
        through: [0, -1],
        sarcophagus: [1927, 4464],
        chest: [1927, 4468],
        doors: [
            [1924, 4472],
            [1931, 4472],
            [1932, 4466],
            [1923, 4466],
        ],
    },
    {
        arrive: [1954, 4477],
        through: [0, -1],
        sarcophagus: [1949, 4468],
        chest: [1953, 4468],
        doors: [
            [1957, 4472],
            [1960, 4468],
            [1959, 4465],
            [1949, 4465],
        ],
    },
    {
        arrive: [1977, 4471],
        through: [0, -1],
        sarcophagus: [1971, 4455],
        chest: [1975, 4458],
        doors: [
            [1980, 4458],
            [1976, 4453],
            [1974, 4453],
            [1969, 4460],
        ],
    },
    {
        arrive: [1927, 4453],
        through: [1, 0],
        sarcophagus: [1933, 4456],
        chest: [1936, 4452],
        doors: [
            [1937, 4459],
            [1941, 4456],
            [1937, 4448],
            [1932, 4450],
        ],
    },
    {
        arrive: [1965, 4444],
        through: [-1, 0],
        sarcophagus: [1954, 4446],
        chest: [1955, 4450],
        doors: [
            [1952, 4447],
            [1953, 4445],
            [1957, 4444],
            [1962, 4448],
        ],
    },
    {
        arrive: [1927, 4424],
        through: [0, 1],
        sarcophagus: [1928, 4431],
        chest: [1926, 4434],
        doors: [
            [1923, 4432],
            [1925, 4440],
            [1929, 4440],
            [1931, 4432],
        ],
    },
    {
        arrive: [1943, 4421],
        through: [0, 1],
        sarcophagus: [1948, 4431],
        chest: [1951, 4427],
        doors: [
            [1946, 4433],
            [1955, 4430],
            [1954, 4424],
            [1949, 4422],
        ],
    },
    {
        arrive: [1974, 4420],
        through: [0, 1],
        sarcophagus: [1976, 4432],
        chest: [1972, 4431],
        doors: [
            [1969, 4427],
            [1967, 4432],
            [1973, 4437],
            [1979, 4430],
        ],
    },
];

const FIRST_LEVEL = 21;
/** "You must have a Thieving level of 21 to enter ... to enter the second treasure chamber you will need 31 Thieving", and so on (Jagex's manual, 2701, 21 October 2006). */
export const levelFor = (chamber: number): number => FIRST_LEVEL + 10 * chamber;

const apart = ([x, y]: [number, number], at: { x: number; y: number }): number => Math.max(Math.abs(x - at.x), Math.abs(y - at.y));

/** Which chamber a tile or an object is in, from none: each thing in them is nearest to the sarcophagus of its own. */
export const chamberOf = (at: { x: number; y: number }): number =>
    CHAMBERS.reduce((nearest, { sarcophagus }, index) => {
        return apart(sarcophagus, at) < apart(CHAMBERS[nearest].sarcophagus, at) ? index : nearest;
    }, 0);
