import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { rewriteLocObjects } from '@engine/cache/locs-codec';

/**
 * A mod's map squares (docs/MODS.md#map-squares): `cache/maps/m<x>_<y>.dat` (the terrain) and `l<x>_<y>.dat` (the
 * objects on it), always both, unencrypted (the importer decrypts what it takes from a Jagex cache, so the client is
 * sent zero keys for them). Squares are named, not numbered, so two mods can want the same one: writing a square makes
 * a mod own it, tag `map:m<x>_<y>`. Two enabled mods owning one square refuse the boot, and so does a mod writing a
 * square the 435 cache has without listing its tag in `overrides`.
 */
export interface ModSquareFiles {
    /** The terrain, the m-file. */
    map: Buffer;
    /** The objects, the l-file, as the mod has it: object ids by its source's numbers. */
    locs: Buffer;
}

/** `<x>_<y>`, the square's name without its m or l. */
export type SquareName = string;

const SQUARE_FILE = /^([ml])(\d{1,3})_(\d{1,3})\.dat$/;

export const squareTag = (square: SquareName): string => `map:m${square}`;

/** The square's region coordinates. */
export const squareAt = (square: SquareName): { x: number; y: number } => {
    const [x, y] = square.split('_').map(Number);
    return { x, y };
};

/** A mod's cache/maps, every square with both its files; anything else there is a problem named in `problems`. */
export const readModSquares = (dir: string, namespace: string, problems: string[]): Map<SquareName, ModSquareFiles> => {
    const squares = new Map<SquareName, Partial<ModSquareFiles>>();
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
        return new Map();
    }
    for (const name of readdirSync(dir).sort()) {
        if (name.startsWith('.')) {
            continue;
        }
        const match = SQUARE_FILE.exec(name);
        if (!match || Number(match[2]) > 255 || Number(match[3]) > 255) {
            problems.push(`${namespace}'s cache/maps/${name}: a square's files are m<x>_<y>.dat and l<x>_<y>.dat, x and y 0 to 255`);
            continue;
        }
        const square = `${Number(match[2])}_${Number(match[3])}`;
        squares.set(square, { ...squares.get(square), [match[1] === 'm' ? 'map' : 'locs']: readFileSync(join(dir, name)) });
    }
    const whole = new Map<SquareName, ModSquareFiles>();
    for (const [square, files] of squares) {
        if (!files.map || !files.locs) {
            problems.push(
                `${namespace}'s cache/maps has ${files.map ? 'm' : 'l'}${square}.dat but not ${files.map ? 'l' : 'm'}${square}.dat: a square needs both`,
            );
            continue;
        }
        whole.set(square, files as ModSquareFiles);
    }
    return whole;
};

/**
 * Why the mods' squares cannot load: two mods owning one, a 435 square written without `overrides`, or an override
 * for a square the mod does not write. Every reason at once.
 */
export const squareClaimProblems = (
    mods: { namespace: string; overrides: string[]; squares: SquareName[] }[],
    isNative: (square: SquareName) => boolean,
): string[] => {
    const problems: string[] = [];
    const owners = new Map<SquareName, string>();
    for (const { namespace, overrides, squares } of mods) {
        for (const square of squares) {
            const owner = owners.get(square);
            if (owner) {
                problems.push(`${namespace} and ${owner} both write the map square ${square} (${squareTag(square)}): they collide`);
                continue;
            }
            owners.set(square, namespace);
            if (isNative(square) && !overrides.includes(squareTag(square))) {
                problems.push(
                    `${namespace} writes the map square ${square}, which the 435 cache has: list "${squareTag(square)}" in its mod.json's overrides to replace it`,
                );
            }
        }
        for (const tag of overrides.filter(tag => tag.startsWith('map:'))) {
            if (!squares.some(square => squareTag(square) === tag)) {
                problems.push(`${namespace} overrides ${tag}, but writes no such square (cache/maps/${tag.slice(4)}.dat and its l-file)`);
            }
        }
    }
    return problems;
};

/**
 * A mod's squares with the objects they place renumbered: an object the mod brings is placed by its source's number
 * (numbers.json `objects`), and goes in under the number the object registry gave its key. `objectId` gives that
 * number for a key; a number the mod does not bring is the 435's and stays.
 */
export const placeModSquares = (
    namespace: string,
    squares: Map<SquareName, ModSquareFiles>,
    sourceNumbers: Record<string, number> | undefined,
    objectId: (key: string) => number | undefined,
): Map<SquareName, ModSquareFiles> => {
    const moved = new Map<number, number>();
    for (const [slug, source] of Object.entries(sourceNumbers ?? {})) {
        const id = objectId(`${namespace}:${slug}`);
        if (id === undefined) {
            throw new Error(`${namespace}'s numbers.json numbers the object ${slug}, but ${namespace}:${slug} is no object it defines`);
        }
        moved.set(source, id);
    }
    return new Map(
        [...squares].map(([square, { map, locs }]) => [
            square,
            { map, locs: moved.size ? rewriteLocObjects(locs, id => moved.get(id) ?? id) : locs },
        ]),
    );
};
