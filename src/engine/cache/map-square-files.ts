import type { Filestore, LandscapeFile, MapFile } from '@runejs/filestore';
import { decodeLocs } from './locs-codec';

/*
 * A map square's two files (archive 5), read as RegionStore of @runejs/filestore reads them and to the same result: its buffer
 * works out a method's name for every byte, which was most of what the world's start took.
 */

const LEVELS = 4;
const SIZE = 64;

const levelsOf = <T>(column: () => T): T[][] => Array.from({ length: LEVELS }, () => Array.from({ length: SIZE }, column));

/** The tiles of an m-file: for each, opcodes up to its height (1) or to a 0, which leaves the height to the client. */
export const decodeMapTiles = (file: Buffer): Omit<MapFile, 'fileId' | 'regionX' | 'regionY'> => {
    const tileHeights = levelsOf(() => new Array<number>(SIZE));
    const bytes = () => levelsOf(() => new Uint8Array(SIZE));
    const [tileSettings, tileOverlayIds, tileOverlayPaths, tileOverlayOrientations, tileUnderlayIds] = [
        bytes(),
        bytes(),
        bytes(),
        bytes(),
        bytes(),
    ];
    let at = 0;
    for (let level = 0; level < LEVELS; level++) {
        for (let x = 0; x < SIZE; x++) {
            for (let y = 0; y < SIZE; y++) {
                for (;;) {
                    if (at >= file.length) {
                        throw new Error(`an m-file ends inside its tiles, at byte ${at}`);
                    }
                    const opcode = file[at++];
                    if (opcode === 0) {
                        break;
                    }
                    if (opcode === 1) {
                        tileHeights[level][x][y] = file[at++];
                        break;
                    }
                    if (opcode <= 49) {
                        tileOverlayIds[level][x][y] = file[at++];
                        tileOverlayPaths[level][x][y] = (opcode - 2) >> 2;
                        tileOverlayOrientations[level][x][y] = (opcode - 2) & 3;
                    } else if (opcode <= 81) {
                        tileSettings[level][x][y] = opcode - 49;
                    } else {
                        tileUnderlayIds[level][x][y] = opcode - 81;
                    }
                }
            }
        }
    }
    return { tileHeights, tileSettings, tileOverlayIds, tileOverlayPaths, tileOverlayOrientations, tileUnderlayIds };
};

const fileOf = (filestore: Filestore, name: string, keys?: number[]): { fileId: number; bytes: Buffer } | null => {
    const file = filestore.getIndex('regions').getFile(name, keys);
    if (!file?.content) {
        return null;
    }
    const { buffer, byteOffset, byteLength } = file.content;
    return { fileId: file.fileId, bytes: Buffer.from(buffer, byteOffset, byteLength) };
};

/** A square's ground, or null when the cache has no such square. */
export const readMapFile = (filestore: Filestore, regionX: number, regionY: number): MapFile | null => {
    const file = fileOf(filestore, `m${regionX}_${regionY}`);
    return file && { fileId: file.fileId, regionX, regionY, ...decodeMapTiles(file.bytes) };
};

/** The objects placed on a square, or null when the cache has none for it or its key does not open them. */
export const readLandscapeFile = (filestore: Filestore, regionX: number, regionY: number): LandscapeFile | null => {
    const file = fileOf(filestore, `l${regionX}_${regionY}`, filestore.regionStore.getMapKeys(regionX, regionY));
    if (!file) {
        return null;
    }
    const landscapeObjects = decodeLocs(file.bytes);
    for (const object of landscapeObjects) {
        object.x += (regionX & 0xff) * SIZE;
        object.y += regionY * SIZE;
    }
    return { fileId: file.fileId, regionX, regionY, landscapeObjects };
};
