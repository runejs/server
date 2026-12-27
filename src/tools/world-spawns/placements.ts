import { existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { ChunkManager } from '@engine/world/map/chunk-manager';
import { Position } from '@engine/world/position';

/** One NPC, or one pile of an object, a source's map square places: its type's id (the source's), and where. */
export interface Placement {
    id: number;
    x: number;
    y: number;
    level: number;
    /** The map square, `<x>_<y>`. */
    square: string;
    /** How many of an object lie there (the OBJ section's count). */
    count?: number;
}

/** A map square's section of placements: its NPCs, or the objects (ground items) lying on it. */
export type Section = 'NPC' | 'OBJ';

/**
 * A map square's placements, from a section of its `.jm2` file (`==== NPC ====` or `==== OBJ ====`): a line `level
 * localX localZ: id` each, an object's with its count after the id. A square's local z is our y.
 */
export const parseSection = (text: string, section: Section, squareX: number, squareY: number): Placement[] => {
    const lines = text.split(`==== ${section} ====`)[1];
    if (!lines) {
        return [];
    }
    const placements: Placement[] = [];
    for (const line of lines.split('\n')) {
        if (line.startsWith('====')) {
            break;
        }
        const match = line.trim().match(/^(\d+) (\d+) (\d+): (\d+)(?: (\d+))?$/);
        if (match) {
            const [, level, localX, localY, id] = match.slice(0, 5).map(Number);
            const placement: Placement = { id, x: squareX * 64 + localX, y: squareY * 64 + localY, level, square: `${squareX}_${squareY}` };
            if (section === 'OBJ') {
                placement.count = match[5] === undefined ? 1 : Number(match[5]);
            }
            placements.push(placement);
        }
    }
    return placements;
};

/** A map square's NPCs (its `==== NPC ====` section), one the source gives twice on a tile once. */
export const parseNpcSection = (text: string, squareX: number, squareY: number): Placement[] =>
    parseSection(text, 'NPC', squareX, squareY).filter(
        (npc, index, all) =>
            all.findIndex(({ id, x, y, level }) => id === npc.id && x === npc.x && y === npc.y && level === npc.level) === index,
    );

/** Every placement of a section in a source's maps (`<data/src>/maps/m<x>_<z>.jm2`), square by square: NPCs unless asked. */
export const readPlacements = (source: string, section: Section = 'NPC'): Placement[] => {
    const dir = join(source, 'maps');
    return readdirSync(dir)
        .map(name => name.match(/^m(\d+)_(\d+)\.jm2$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .sort((a, b) => Number(a[1]) - Number(b[1]) || Number(a[2]) - Number(b[2]))
        .flatMap(match => {
            const [text, x, y] = [readFileSync(join(dir, match[0]), 'utf8'), Number(match[1]), Number(match[2])];
            return section === 'NPC' ? parseNpcSection(text, x, y) : parseSection(text, section, x, y);
        });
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

const FLOOR_BLOCKED = 1;
/** On a tile's own flags: it belongs to a bridge, and is walked a level down. */
const FLOOR_BRIDGE = 2;

/**
 * Whether the 435 map blocks the floor of a tile that the source's own map does not. The same layer is asked of both: where the 435 map has a bridge over
 * the tile it is the bridge's floor, a level up in the maps, and everywhere else the ground's, though the source has a bridge there.
 */
export const floorShutSince = (
    source: string,
    chunks: Pick<ChunkManager, 'getTile' | 'regionMap'>,
): ((at: Pick<Placement, 'x' | 'y' | 'level'>) => boolean) => {
    const sourceFlags = floorFlagsOf(source);
    return ({ x, y, level }) => {
        if (!chunks.getTile(new Position(x, y, level)).blocked) {
            return false;
        }
        const above = chunks.regionMap.get(`${x >> 6},${y >> 6}`)?.mapFile?.tileSettings[level + 1]?.[x & 63][y & 63] ?? 0;
        const layer = (above & FLOOR_BRIDGE) !== 0 ? level + 1 : level;
        return (sourceFlags(x, y, layer) & FLOOR_BLOCKED) === 0;
    };
};
