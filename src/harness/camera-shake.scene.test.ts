import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A camera shake on each axis the client has, as the server sends one (CAM_SHAKE), long enough for each sine to go
 * negative: the client keeps drawing through every one of them. A yaw shake (axis 3) used to stop the client at the
 * first negative offset, indexing its sine table with it; Demon Slayer's vision sways the yaw (OSRS recording 1723:
 * axis 3, amplitude 90, frequency 1).
 */
describe('a camera shake on every axis', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 23 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['east-west', 0],
        ['height', 1],
        ['north-south', 2],
        ['yaw', 3],
        ['pitch', 4],
    ] as const)('keeps drawing through a %s shake', async (_name, axis) => {
        const self = scene.world.findPlayer(scene.username)!;
        // Frequency 100 swings the sine through a whole turn every 6.3 client cycles, so it is negative within a tick
        self.outgoingPackets.shakeCamera(axis, 0, 90, 100);
        const before = await (player as any).client.call('status');
        await time.advance(5);
        const after = await (player as any).client.call('status');
        expect(after.error).toBeNull();
        expect(after.gameStatus).toBe(30);
        expect(after.frames).toBeGreaterThan(before.frames);
        self.outgoingPackets.resetCamera?.();
    });

    it("keeps drawing through the vision's yaw sway, past half its period", async () => {
        const self = scene.world.findPlayer(scene.username)!;
        // Recording 1723's sway: axis 3, amplitude 90, frequency 1; its sine turns negative after about 314 cycles
        self.outgoingPackets.shakeCamera(3, 0, 90, 1);
        const before = await (player as any).client.call('status');
        await time.advance(14);
        const after = await (player as any).client.call('status');
        expect(after.error).toBeNull();
        expect(after.frames).toBeGreaterThan(before.frames);
    });

    it('is over for one who logs out while it sways, and comes back', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        self.outgoingPackets.shakeCamera(3, 0, 90, 1);
        await time.advance(3);
        // The client keeps the sway over a logout: only this packet ends it
        const givenBack = jest.spyOn(OutboundPacketHandler.prototype, 'resetCamera');
        await scene.relog(time);
        await time.advance(2);
        expect(givenBack).toHaveBeenCalledTimes(1);
        givenBack.mockRestore();
    });
});
