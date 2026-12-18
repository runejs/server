import { CLIENT_FEATURE_SEQUENCES, hasClientFeature } from '@engine/world/actor/player/client-features';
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

const describeWithLegacy = process.env.RUNEJS_LEGACY_CLIENT_DIR ? describe : describe.skip;

/**
 * A server with its sequences in the newer format (docs/MODS.md#sequences-and-the-client) turns away a client that
 * cannot read group 64: RUNEJS_LEGACY_CLIENT_DIR's, a client from before that release, which reports no sequences bit.
 */
describeWithLegacy('a server with its sequences in the newer format, and a client from before them', () => {
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_LEGACY_CLIENT_DIR;
        scene = await Scene.create({ seed: 18 });
        // Set after the build: the check reads it at login, and this scene's cache stays the 435's for the others
        serverConfig.minimumClientVersion = undefined;
        serverConfig.sequenceFormat = 'newer';
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    });

    afterAll(async () => {
        serverConfig.sequenceFormat = undefined;
        await scene?.destroy();
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    it("tells the player their client cannot read the server's animations", async () => {
        await time.advance(6);
        const chat = (await player.look()).chat.map(line => line.text);
        expect(chat).toEqual(
            expect.arrayContaining([
                "Your client cannot read this server's animations: it needs a RuneJS release client that reads the newer format.",
            ]),
        );
    });

    it('then logs them out', async () => {
        await time.advance(10);
        expect(scene.world.findPlayer(scene.username)).toBeNull();
    });
});

/**
 * The harness's own client reads group 64 (sequences bit), as every scene's does since that release: a server with
 * its sequences in the newer format lets it in and keeps it.
 */
describe('a server with its sequences in the newer format, and the harness client', () => {
    let scene: Scene;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 19 });
        serverConfig.minimumClientVersion = undefined;
        serverConfig.sequenceFormat = 'newer';
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ time } = await scene.begin());
    });

    afterAll(async () => {
        serverConfig.sequenceFormat = undefined;
        await scene?.destroy();
    });

    it('reports that it reads the newer format, and stays', async () => {
        await time.advance(16);
        const online = scene.world.findPlayer(scene.username);
        expect(online).not.toBeNull();
        expect(hasClientFeature(online!, CLIENT_FEATURE_SEQUENCES)).toBe(true);
    });
});
