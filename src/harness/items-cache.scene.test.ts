import { findItem } from '@engine/config/config-handler';
import type { Look } from './player';
import { Scene } from './scene';

/**
 * The client names an inventory item from its own copy of the cache, not from anything the server sends. So the
 * name the client shows is the proof that the item group the cache holds decodes in the client. Run with
 * `RUNEJS_CACHE_DIR` pointing at a cache the filestore's packer wrote, this is the test that the packer's output
 * is a cache the client accepts.
 */
describe('item names come from the cache the client was given', () => {
    const SEED = 5;
    const AT = { x: 3222, y: 3218 };
    const gameId = (key: string): number => findItem(key)!.gameId;

    let scene: Scene;
    let look: Look;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: AT, inventory: [gameId('rs:bronze_dagger'), gameId('rs:coins')] });
        const { player, time } = await scene.begin();
        await time.advance(1);
        look = await player.look();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('shows the bronze dagger by the name the cache gives it', () => {
        expect(look.inventory.map(item => item.name)).toEqual(['Bronze dagger', 'Coins']);
    });

    it('agrees with the server about which items they are', () => {
        expect(look.inventory.map(item => item.id)).toEqual(scene.truth().player.inventory.map(item => item?.itemId));
    });
});
