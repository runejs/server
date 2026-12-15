import 'source-map-support/register';
import { logger } from '@runejs/common';
import { setupConfig } from '@server/game/game-server';

/**
 * `npm run cache:build`: loads the server configuration exactly as the game server does, which builds the cache
 * from config into the built cache directory, and exits. The update server serves that directory, so this runs
 * before it starts.
 */
setupConfig()
    .then(ok => {
        process.exit(ok ? 0 : 1);
    })
    .catch(error => {
        logger.error(`Could not build the cache: ${error?.stack || error}`);
        process.exit(1);
    });
