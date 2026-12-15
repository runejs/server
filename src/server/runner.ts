import 'source-map-support/register';

import { initErrorHandling } from '@engine/util/error-handling';
import { activeWorld } from '@engine/world';
import { logger } from '@runejs/common';
import { launchLoginServer } from '@runejs/login-server';
import { launchUpdateServer } from '@server/update/update-server';
import { launchGameServer } from '@server/game/launch';
import { redactLoginPasswords } from '@server/login-log';

const shutdownEvents = [
    'SIGHUP',
    'SIGINT',
    'SIGQUIT',
    'SIGILL',
    'SIGTRAP',
    'SIGABRT',
    'SIGBUS',
    'SIGFPE',
    'SIGUSR1',
    'SIGSEGV',
    'SIGUSR2',
    'SIGTERM',
];

let running: boolean = true;
let type: 'game' | 'login' | 'update' = 'game';

if (process.argv.indexOf('-login') !== -1) {
    type = 'login';
} else if (process.argv.indexOf('-update') !== -1) {
    type = 'update';
}

shutdownEvents.forEach(signal =>
    process.on(signal as any, () => {
        if (!running) {
            return;
        }
        running = false;

        logger.warn(`${signal} received.`);

        if (type === 'game') {
            activeWorld?.shutdown();
        }

        logger.info(`${type.charAt(0).toUpperCase()}${type.substring(1)} Server shutting down...`);
        process.exit(0);
    }),
);

initErrorHandling();

// A crash would otherwise take every online player's unsaved progress with it: shutting the world down logs
// them all out, and logging out is what writes a save.
process.on('uncaughtException', error => {
    logger.error(`Uncaught exception: ${error?.stack || error}`);
    if (running && type === 'game') {
        running = false;
        activeWorld?.shutdown();
    }
    process.exit(1);
});

if (type === 'game') {
    launchGameServer();
} else if (type === 'login') {
    redactLoginPasswords(logger);
    launchLoginServer();
} else if (type === 'update') {
    const { updateServer } = launchUpdateServer();
    // After `npm run cache:build`, a SIGHUP makes it serve the new build without a restart.
    process.on('SIGHUP', () => updateServer.reload());
}
