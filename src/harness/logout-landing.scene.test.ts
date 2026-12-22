import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A player who logs out on the tick they land from a teleport, or walk into a new chunk, is logged out. The packets for
 * the new chunk wait for the next tick, and they used to be thrown away: the client, a step behind the cipher, read the
 * logout as another packet about two times in five, sat frozen, lost its connection and logged itself back in.
 */
const LOGOUT_TAB = 10;
const LOGOUT_BUTTON = 'widget:' + ((182 << 16) | 6);
const LOGIN_SCREEN = 10;
const ROUNDS = 10;

describe('logging out on a landing', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 67 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(`logs out and in again ${ROUNDS} times running`, async () => {
        for (let round = 0; round < ROUNDS; round++) {
            self()!.teleport(round % 2 ? new Position(3222, 3218, 0) : new Position(3225, 3234, 0));
            await time.advance(1);
            await scene.relog(time);
            await time.advance(2);
        }
        expect(self()).toBeTruthy();
    }, 200_000);

    it('logs out by the Logout button, and stays out', async () => {
        await player.openTab(LOGOUT_TAB);
        await time.advance(1);
        self()!.teleport(new Position(3225, 3222, 0));
        await player.click(LOGOUT_BUTTON);
        await time.advance(1);
        const seen: number[] = [];
        for (let step = 0; step < 20; step++) {
            seen.push((await time.clientStep()).gameStatus);
        }
        expect(seen[seen.length - 1]).toBe(LOGIN_SCREEN);
        expect(self()).toBeFalsy();
    });
});
