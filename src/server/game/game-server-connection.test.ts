import type { Socket } from 'net';

/** A clock the tests move by hand: `pass` ends that many ticks, one by one. */
const mockClock = {
    currentTick: 0,
    waiting: [] as { until: number; resolve: () => void }[],
    ticks: (count: number): Promise<void> =>
        new Promise(resolve => mockClock.waiting.push({ until: mockClock.currentTick + count, resolve })),
};
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return mockClock;
    },
}));

import { ZERO_TERMINATED } from '@engine/net/client-packet-sizes';
import { incomingPackets } from '@engine/net/inbound-packet-handler';
import { PlayerLock } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { ByteBuffer } from '@runejs/common';
import { GameServerConnection, SILENT_TICKS } from './game-server-connection';

/**
 * How the connection cuts the client's byte stream into packets. With a cipher that adds nothing, the opcodes are
 * plain bytes here. What matters is that every packet starts where the last one ended: a packet read too long or
 * thrown away puts the cipher out of step and the rest of the session decodes as garbage.
 */
describe('the game connection reading packets', () => {
    const received: { opcode: number; bytes: number[] }[] = [];
    const record = (opcode: number) => (_: Player, packet: { buffer: ByteBuffer }) => received.push({ opcode, bytes: [...packet.buffer] });

    const connect = () =>
        new GameServerConnection(
            {} as Socket,
            { username: 'tester', inCipher: { rand: () => 0 }, lock: new PlayerLock() } as unknown as Player,
        );
    const bytes = (...parts: (number | string)[]): ByteBuffer =>
        new ByteBuffer(Buffer.from(parts.flatMap(part => (typeof part === 'string' ? [...Buffer.from(part)] : [part]))));

    beforeEach(() => {
        received.length = 0;
        incomingPackets.set(246, { opcode: 246, size: ZERO_TERMINATED, handler: record(246) });
        incomingPackets.set(160, { opcode: 160, size: 1, handler: record(160) });
        incomingPackets.delete(202);
    });

    afterAll(() => {
        incomingPackets.delete(246);
        incomingPackets.delete(160);
    });

    test('a command ends at its zero byte, an unhandled client packet is stepped over, and the rest stays whole', () => {
        // move 1 2 | focus 1 | 202 (ten bytes the server has no handler for) | focus 0
        connect().decodeMessage(bytes(246, 'move 1 2', 0, 160, 1, 202, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 160, 0));
        expect(received).toEqual([
            { opcode: 246, bytes: [...Buffer.from('move 1 2'), 0] },
            { opcode: 160, bytes: [1] },
            { opcode: 160, bytes: [0] },
        ]);
    });

    test('a command split across two reads waits for its zero byte', () => {
        const connection = connect();
        connection.decodeMessage(bytes(246, 'move 1'));
        expect(received).toEqual([]);
        connection.decodeMessage(bytes(' 2', 0, 160, 1));
        expect(received).toEqual([
            { opcode: 246, bytes: [...Buffer.from('move 1 2'), 0] },
            { opcode: 160, bytes: [1] },
        ]);
    });
});

/** A client whose network is gone says nothing, and its socket stays open: only the silence tells. */
describe('a game connection that falls silent', () => {
    const pass = async (ticks: number): Promise<void> => {
        for (let i = 0; i < ticks; i++) {
            mockClock.currentTick++;
            const due = mockClock.waiting.filter(({ until }) => until <= mockClock.currentTick);
            mockClock.waiting = mockClock.waiting.filter(({ until }) => until > mockClock.currentTick);
            due.forEach(({ resolve }) => resolve());
            await Promise.resolve();
            await Promise.resolve();
        }
    };
    const open = () => {
        const socket = { destroyed: false, destroy: jest.fn(() => (socket.destroyed = true)) };
        const player = { username: 'tester', inCipher: { rand: () => 0 }, lock: new PlayerLock() } as unknown as Player;
        return { socket, connection: new GameServerConnection(socket as unknown as Socket, player) };
    };

    beforeEach(() => {
        mockClock.waiting = [];
        incomingPackets.set(13, { opcode: 13, size: 0, handler: () => undefined });
    });

    afterAll(() => {
        incomingPackets.delete(13);
    });

    test('is closed after a hundred ticks, and not before', async () => {
        const { socket } = open();
        await pass(SILENT_TICKS - 1);
        expect(socket.destroyed).toBe(false);
        await pass(1);
        expect(socket.destroyed).toBe(true);
    });

    test('stays open as long as the heartbeat comes, and counts from the last one', async () => {
        const { socket, connection } = open();
        for (let beat = 0; beat < 5; beat++) {
            await pass(60);
            connection.decodeMessage(new ByteBuffer(Buffer.from([13])));
        }
        await pass(SILENT_TICKS - 1);
        expect(socket.destroyed).toBe(false);
        await pass(1);
        expect(socket.destroyed).toBe(true);
    });

    test('one already closed is let go of', async () => {
        const { socket } = open();
        socket.destroyed = true;
        await pass(SILENT_TICKS);
        expect(socket.destroy).not.toHaveBeenCalled();
        expect(mockClock.waiting).toEqual([]);
    });
});
