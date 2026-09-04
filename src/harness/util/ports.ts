import { createServer } from 'net';

/**
 * Asks the operating system for a port nobody is listening on right now.
 *
 * There is an unavoidable window between the port being released here and it being bound again by whoever asked,
 * but that is the standard trade-off for processes that must agree on a port before they start.
 */
export const freePort = (): Promise<number> =>
    new Promise((resolve, reject) => {
        const probe = createServer();
        probe.unref();
        probe.on('error', reject);
        probe.listen(0, '127.0.0.1', () => {
            const address = probe.address();
            if (!address || typeof address === 'string') {
                probe.close();
                reject(new Error('Could not determine a free port.'));
                return;
            }

            const { port } = address;
            probe.close(() => resolve(port));
        });
    });
