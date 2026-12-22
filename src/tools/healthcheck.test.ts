import { type AddressInfo, type Server, createServer } from 'net';
import { createInterface } from 'readline';
import { ticksPassed } from './healthcheck';

describe("the healthcheck's look at the tick", () => {
    let server: Server;
    const adminThat = (tick: () => number | undefined): Promise<number> =>
        new Promise(resolve => {
            server = createServer(socket => {
                socket.on('error', () => undefined);
                const lines = createInterface({ input: socket });
                lines.on('error', () => undefined);
                lines.on('line', line => {
                    socket.write(`${JSON.stringify({ id: JSON.parse(line).id, result: { tick: tick(), players: [] } })}\n`);
                });
            });
            server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
        });
    afterEach(() => server.close());

    it('sees a world that ticks', async () => {
        let tick = 41;
        expect(await ticksPassed(await adminThat(() => tick++), 2000, 5)).toBe(1);
    });

    it('sees one that has stopped, though it answers', async () => {
        expect(await ticksPassed(await adminThat(() => 41), 150, 5)).toBe(0);
    });

    it('fails on an answer with no tick, and on no answer at all', async () => {
        await expect(ticksPassed(await adminThat(() => undefined), 500, 5)).rejects.toThrow('without a tick');
        server.close();
        await expect(ticksPassed(1, 500, 5)).rejects.toThrow();
    });
});
