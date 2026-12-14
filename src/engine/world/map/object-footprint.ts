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
