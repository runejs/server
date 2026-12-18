import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import type { Look } from './player';
import { Scene } from './scene';

/**
 * The loop from config to client closes: an item that exists only in config, with a name the 435 cache never
 * had, is given a registered id, built into the cache, and read by a client that started from the unbuilt source
 * cache and had to fetch the rebuilt item group through the update server. The data directory is a copy, so the
 * checked-in items and registry are untouched.
 */
describe('an item written in config reaches the client', () => {
    const SEED = 7;
    const AT = { x: 3222, y: 3218 };
    const NAME = 'Harness test item';

    let dataDir: string;
    let scene: Scene;
    let look: Look;

    beforeAll(async () => {
        dataDir = mkdtempSync(join(tmpdir(), 'runejs-data-'));
        cpSync('data', dataDir, { recursive: true });
        // A new item with the bronze dagger's models, registered on boot with the next free id.
        const daggers = JSON.parse(
            readFileSync(join(dataDir, 'config', 'items', 'equipment', 'standard-metals', 'bronze-weapons.json'), 'utf8'),
        );
        const { model, wear } = daggers['rs:bronze_dagger'].cache;
        writeFileSync(
            join(dataDir, 'config', 'items', 'harness.json'),
            JSON.stringify({
                'rs:harness_test_item': {
                    cache: { name: NAME, value: 1, inventory_options: [null, 'Wield', null, null, null], model, wear, noted: true },
                },
            }),
        );

        scene = await Scene.create({ seed: SEED, dataDir, builtCacheDir: join(dataDir, 'build'), clientCache: 'source' });
        scene.placePlayer({
            at: AT,
            inventory: [findItem('rs:harness_test_item')!.gameId, findItem('rs:harness_test_item:noted')!.gameId],
        });
        const { player, time } = await scene.begin();
        await time.advance(1);
        look = await player.look();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is registered with an id the 435 cache never used', () => {
        expect(findItem('rs:harness_test_item')!.gameId).toBeGreaterThanOrEqual(9932);
        const registry = JSON.parse(readFileSync(join(dataDir, 'config', 'item-registry.json'), 'utf8'));
        expect(registry.ids['rs:harness_test_item']).toBe(findItem('rs:harness_test_item')!.gameId);
        // Its build recorded, past the committed ones
        expect(Math.max(...Object.values(registry.builds.items as Record<string, number>))).toBeGreaterThan(130);
    });

    it('is shown by the client under the name config gave it, and so is its note', () => {
        expect(look.inventory.map(item => item.name)).toEqual([NAME, NAME]);
    });

    it('was built into the cache the server serves', () => {
        const stamp = JSON.parse(readFileSync(join(dataDir, 'build', 'built.json'), 'utf8'));
        expect(stamp.itemCount).toBeGreaterThan(findItem('rs:harness_test_item:noted')!.gameId);
    });
});
