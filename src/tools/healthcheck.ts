import { connect } from 'net';
import { createInterface } from 'readline';

/**
 * The game server's health, for Docker (deploy/host/compose.yaml): the game port takes a connection, and the world's tick
 * moves on while this watches. A world that has stopped still takes connections, so the port alone says nothing of it.
 * Exits 0 when well; otherwise 1, with the reason on its output, which `docker inspect` keeps.
 *
 * Imports nothing of the server's, as it runs every half minute beside it.
 */

const opens = (port: number, host: string): Promise<void> =>
    new Promise((resolve, reject) => {
        const socket = connect(port, host, () => {
            socket.destroy();
            resolve();
        });
        socket.on('error', reject);
    });

/** Asks the admin channel for the tick until it changes; how far it moved, or 0 when it had not within `withinMs`. */
export const ticksPassed = (adminPort: number, withinMs: number, everyMs = 300, host = '127.0.0.1'): Promise<number> =>
    new Promise((resolve, reject) => {
        const socket = connect(adminPort, host);
        let first: number | null = null;
        let id = 0;
        let next: NodeJS.Timeout | undefined;
        const done = (settle: () => void): void => {
            clearTimeout(deadline);
            clearTimeout(next);
            // Closed in order, not cut off: the server must not see a reset every half minute
            socket.end();
            settle();
        };
        const deadline = setTimeout(
            () => done(() => (first === null ? reject(new Error('the admin channel gave no answer')) : resolve(0))),
            withinMs,
        );
        const ask = (): void => void socket.write(`${JSON.stringify({ id: ++id, op: 'status' })}\n`);
        socket.on('connect', ask);
        socket.on('error', error => done(() => reject(error)));
        const lines = createInterface({ input: socket });
        // It gives the socket's own errors again, and one nobody listens for would end the process
        lines.on('error', () => undefined);
        lines.on('line', line => {
            const tick = (JSON.parse(line) as { result?: { tick?: number } }).result?.tick;
            if (typeof tick !== 'number') {
                done(() => reject(new Error(`the admin channel answered without a tick: ${line.slice(0, 200)}`)));
            } else if (first !== null && tick !== first) {
                const passed = tick - first;
                done(() => resolve(passed));
            } else {
                first = tick;
                next = setTimeout(ask, everyMs);
            }
        });
    });

const main = async (): Promise<void> => {
    const gamePort = Number(process.env.RUNEJS_GAME_PORT ?? 43594);
    const adminPort = Number(process.env.RUNEJS_ADMIN_PORT ?? 43590);
    // Eight ticks: a slow one is not a stopped one
    const WATCH_MS = 5000;
    await opens(gamePort, '127.0.0.1').catch(error => {
        throw new Error(`the game port ${gamePort} is closed: ${error.message}`);
    });
    const passed = await ticksPassed(adminPort, WATCH_MS).catch(error => {
        throw new Error(`the tick cannot be read on the admin port ${adminPort}: ${error.message}`);
    });
    if (passed === 0) {
        throw new Error(`the world has not ticked for ${WATCH_MS / 1000} seconds`);
    }
};

if (require.main === module) {
    main().then(
        () => process.exit(0),
        error => {
            console.log(`Unhealthy: ${(error as Error).message}`);
            process.exit(1);
        },
    );
}
