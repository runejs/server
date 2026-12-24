import type { Server } from 'net';

/**
 * The port a server listens on, once it does: for one opened on port 0, the one the system gave it. A server that cannot listen
 * fails here.
 *
 * So a port is never looked for first and opened later. Another scene testing beside this one was given the same number meanwhile
 * (the gateway opens seconds after the rest), and this scene's client then talked to that scene's world.
 */
export const portOf = (server: Server): Promise<number> =>
    new Promise((resolve, reject) => {
        const answer = (): void => {
            const address = server.address();
            if (address && typeof address !== 'string') {
                resolve(address.port);
            } else {
                reject(new Error('The server listens on no port.'));
            }
        };
        if (server.listening) {
            answer();
            return;
        }
        server.once('error', reject);
        server.once('listening', () => {
            server.off('error', reject);
            answer();
        });
    });
