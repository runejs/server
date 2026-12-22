import type { World } from '@engine/world/world';
import { filestore } from '@server/game/game-server';
import type { PlacedObject } from './walk';

/** The whole world of map squares, far past the 435's last one. */
export const SQUARES = { x: 128, y: 256 };

/** Loads the whole map into a world, and says how many squares have scenery the cache's keys do not open. */
export const loadWholeMap = ({ chunkManager }: World): number => {
    const hasMap = (x: number, y: number): boolean => {
        try {
            return filestore.regionStore.getMapFile(x, y) !== null;
        } catch {
            return false;
        }
    };
    let unread = 0;
    for (let x = 0; x < SQUARES.x; x++) {
        for (let y = 0; y < SQUARES.y; y++) {
            chunkManager.registerMapRegion(x, y);
            unread += !chunkManager.regionMap.has(`${x},${y}`) && hasMap(x, y) ? 1 : 0;
        }
    }
    return unread;
};

/** Every object on the loaded map, where it stands for the player: a level down when it is over a bridge. */
export const objectsOn = ({ chunkManager }: World): PlacedObject[] => {
    const placed: PlacedObject[] = [];
    for (const { objects, mapFile } of chunkManager.regionMap.values()) {
        for (const object of objects) {
            const bridged = (mapFile.tileSettings[1][object.x & 63][object.y & 63] & 0x2) === 2;
            placed.push({ object, at: { x: object.x, y: object.y, level: object.level - (bridged ? 1 : 0) } });
        }
    }
    return placed;
};
