import { join } from 'path';

/**
 * Where the server's data lives: `data/` under the working directory unless the server config says otherwise.
 * The harness points a scene at a copy so a test can change items without touching the checked-in files.
 */
let dataDir = 'data';

export const setDataDir = (dir: string): void => {
    dataDir = dir;
};

export const getDataDir = (): string => dataDir;

export const dataPath = (...segments: string[]): string => join(dataDir, ...segments);
