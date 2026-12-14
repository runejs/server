import { serverConfig } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A server that needs a newer client turns away one that is too old: the development client the harness drives
 * reports no version, so it is told what the server needs and where to get it, then logged out.
 */
describe('a server that needs a newer client', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 17 });
        serverConfig.minimumClientVersion = 2;
        serverConfig.clientDownload = 'the dynaquest client branch';
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells the player which client the server needs, and where to get it', async () => {
        await time.advance(6);
        const chat = (await player.look()).chat.map(line => line.text);
        expect(chat).toEqual(
            expect.arrayContaining([
                'This server needs the RuneJS release client, version 2 or newer.',
                'Get the new client: the dynaquest client branch',
            ]),
        );
    });

    it('then logs them out', async () => {
        await time.advance(10);
        expect(scene.world.findPlayer(scene.username)).toBeNull();
    });
});
