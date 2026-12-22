import { type AddressInfo, connect } from 'net';
import { startAdminServer } from './admin-server';

/** A line reader gives its socket's errors again, and one nobody listens for ends the process, the game with it. */
describe('an admin connection that is reset', () => {
    it('leaves the server running, and answering', async () => {
        const server = await startAdminServer(0);
        const { port } = server.address() as AddressInfo;
        for (let i = 0; i < 10; i++) {
            const socket = connect(port, '127.0.0.1');
            socket.on('error', () => undefined);
            await new Promise(resolve => socket.on('connect', resolve));
            socket.write('{"id":1,"op":"nothing"}\n{"id":2');
            await new Promise(resolve => setTimeout(resolve, 5));
            socket.resetAndDestroy();
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        const answer = await new Promise<string>(resolve => {
            const socket = connect(port, '127.0.0.1', () => socket.write('{"id":3,"op":"nothing"}\n'));
            socket.on('data', data => {
                socket.end();
                resolve(data.toString());
            });
        });
        expect(answer).toContain('Unknown op: nothing');
        await new Promise(resolve => server.close(resolve));
    });
});
