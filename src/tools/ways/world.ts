import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { itemSpawns } from '@engine/config/config-handler';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { loadServerConfiguration, serverConfig } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from '../dead-clicks/answers';

/** Everything the walk needs to have found: fewer, and it set out from nowhere or the map did not load. */
export const LEAST_TILES = 500_000;

/** The server's own world with nobody in it, for stand-ins to walk about in. */
export const loadWorld = async (
    saves: string,
): Promise<{ world: Awaited<ReturnType<typeof activateGameWorld>>; driver: ManualTickDriver }> => {
    logger.pinoLogger.level = 'silent';
    // The loader only logs a plugin it cannot load, and every way of that plugin's would look shut
    const failures: string[] = [];
    const error = logger.error.bind(logger);
    logger.error = (...messages: unknown[]): void => {
        if (String(messages[0]).startsWith('Error loading plugin')) {
            failures.push(String(messages[0]));
        }
        error(...messages);
    };
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    // The stand-ins are nobody's players: they skip the tutorial, and whatever is saved of them is thrown away
    serverConfig.newPlayerStart = 'demo';
    // Nobody comes by while they are on their way
    serverConfig.randomEvents = false;
    serverConfig.playerSavePath = saves;
    itemSpawns.length = 0;
    const driver = new ManualTickDriver();
    const world = await activateGameWorld(driver);
    if (failures.length) {
        throw new Error(failures.join('\n'));
    }
    logger.pinoLogger.level = 'silent';
    keepOutOfTheCatalogue();
    return { world, driver };
};

/** Runs a check with a folder of its own for what is saved of its stand-ins, and exits with what it returns. */
export const runWithSaves = (check: (saves: string) => Promise<number>): void => {
    const saves = mkdtempSync(join(tmpdir(), 'runejs-ways-'));
    void check(saves)
        .finally(() => rmSync(saves, { recursive: true, force: true }))
        .then(
            code => process.exit(code),
            error => {
                console.error(error);
                process.exit(1);
            },
        );
};
