import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';

/**
 * The tiles a map object occupies: its anchor is the south-west corner, and its width and height come from its
 * definition, swapped when it is turned a quarter.
 */
export interface ObjectFootprint {
    x: number;
    y: number;
    level: number;
    width: number;
    height: number;
}

export const objectFootprint = (object: LandscapeObject): ObjectFootprint => {
    const definition = filestore.configStore.objectStore.getObject(object.objectId);
    if (!definition) {
        logger.warn(`Object with id ${object.objectId} does not exist in the object store.`);
    }

    let width = definition?.rendering?.sizeX || 1;
    let height = definition?.rendering?.sizeY || 1;
    if (width < 1) {
        width = 1;
    }
    if (height < 1) {
        height = 1;
    }

    if (object.orientation === 1 || object.orientation === 3) {
        [width, height] = [height, width];
    }

    return { x: object.x, y: object.y, level: object.level, width, height };
};

/**
 * The tiles around the footprint, nearest to `from` first, which is where an actor stands to use the object.
 */
export const tilesAround = (footprint: ObjectFootprint, from: { x: number; y: number }): { x: number; y: number }[] => {
    const tiles: { x: number; y: number }[] = [];
    for (let x = footprint.x - 1; x <= footprint.x + footprint.width; x++) {
        for (let y = footprint.y - 1; y <= footprint.y + footprint.height; y++) {
            const inside = x >= footprint.x && x < footprint.x + footprint.width && y >= footprint.y && y < footprint.y + footprint.height;
            if (!inside) {
                tiles.push({ x, y });
            }
        }
    }

    const distance = (tile: { x: number; y: number }): number => (tile.x - from.x) ** 2 + (tile.y - from.y) ** 2;
    return tiles.sort((a, b) => distance(a) - distance(b));
};
