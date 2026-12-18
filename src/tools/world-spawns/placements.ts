import { readFileSync, readdirSync } from 'fs';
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
