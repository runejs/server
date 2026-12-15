import { builtCacheCrcs } from '@server/game/game-server';
import { Scene } from './scene';

/**
 * The stale-cache check compares the archive CRCs a client sends at login with the built cache's. That only works
 * if a client holding exactly the built cache sends exactly those CRCs; were they computed differently, every player
 * would be told to restart after every deploy. A real client, given the built cache, proves they are the same.
 */
describe('the cache a client logs in with', () => {
    const SEED = 13;
    let scene: Scene;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const { time } = await scene.begin();
        await time.advance(10);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is reported with the CRCs the built cache has, archive for archive', () => {
        const reported = scene.world.findPlayer(scene.username)!.metadata.clientCacheCrcs;
        expect(reported).toHaveLength(13);
        expect(reported).toEqual(builtCacheCrcs.slice(0, 13));
    });

    it('so a client with the current items is not told to restart', () => {
        expect(scene.world.playerOnline(scene.username)).toBe(true);
    });
});
