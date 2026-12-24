import { createServer } from 'net';
import { portOf } from './ports';

describe('the port of a server opened on port 0', () => {
    it('is the one the system gave it, and it holds that one', async () => {
        const [one, two] = [createServer().listen(0, '127.0.0.1'), createServer().listen(0, '127.0.0.1')];
        const ports = [await portOf(one), await portOf(two)];
        expect(ports[0]).toBeGreaterThan(0);
        expect(ports[1]).not.toBe(ports[0]);
        // Asked again once it listens
        expect(await portOf(one)).toBe(ports[0]);

        const late = createServer().listen(ports[0], '127.0.0.1');
        await expect(portOf(late)).rejects.toThrow('EADDRINUSE');
        await Promise.all([one, two].map(server => new Promise(done => server.close(done))));
    });
});
