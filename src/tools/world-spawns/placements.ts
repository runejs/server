import { existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';

/** One NPC a 2004scape map square places: its type's id (2004scape's), and where. */
export interface Placement {
    id: number;
    x: number;
    y: number;
    level: number;
    /** The map square, `<x>_<y>`. */
    square: string;
}

/**
 * A map square's NPCs, from its `.jm2` file's `==== NPC ====` section: a line `level localX localZ: id` each. A
 * square's local z is our y.
 */
export const parseNpcSection = (text: string, squareX: number, squareY: number): Placement[] => {
    const section = text.split('==== NPC ====')[1];
    if (!section) {
        return [];
    }
    const placements: Placement[] = [];
    for (const line of section.split('\n')) {
        if (line.startsWith('====')) {
            break;
        }
        const match = line.trim().match(/^(\d+) (\d+) (\d+): (\d+)$/);
        if (match) {
            const [, level, localX, localY, id] = match.map(Number);
            placements.push({ id, x: squareX * 64 + localX, y: squareY * 64 + localY, level, square: `${squareX}_${squareY}` });
        }
    }
    return placements;
};

/** Every NPC placement in 2004scape's maps (`<data/src>/maps/m<x>_<z>.jm2`), square by square. */
export const readPlacements = (source: string): Placement[] => {
    const dir = join(source, 'maps');
    return readdirSync(dir)
        .map(name => name.match(/^m(\d+)_(\d+)\.jm2$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .sort((a, b) => Number(a[1]) - Number(b[1]) || Number(a[2]) - Number(b[2]))
        .flatMap(match => parseNpcSection(readFileSync(join(dir, match[0]), 'utf8'), Number(match[1]), Number(match[2])));
};

/**
 * The source's own floor flags (each `.jm2` file's `==== MAP ====` section, a line `level localX localZ: ... f<flags>`
 * per tile that has any), by square, read as asked for. Bit 1 blocks the tile, as in the 435 map.
 */
export const floorFlagsOf = (source: string): ((x: number, y: number, level: number) => number) => {
    const squares = new Map<string, Map<string, number>>();
    const square = (squareX: number, squareY: number): Map<string, number> => {
        const key = `${squareX}_${squareY}`;
        let flags = squares.get(key);
        if (!flags) {
            flags = new Map();
            const file = join(source, 'maps', `m${key}.jm2`);
            const section = existsSync(file) ? readFileSync(file, 'utf8').split('==== MAP ====')[1]?.split('====')[0] : undefined;
            for (const line of section?.split('\n') ?? []) {
                const match = line.match(/^(\d) (\d+) (\d+):.*\bf(\d+)/);
                if (match) {
                    flags.set(`${match[1]},${match[2]},${match[3]}`, Number(match[4]));
                }
            }
            squares.set(key, flags);
        }
        return flags;
    };
    return (x, y, level) => square(x >> 6, y >> 6).get(`${level},${x & 63},${y & 63}`) ?? 0;
};
