import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An item lying on a table is clicked where the client draws it, raised by the table's height: shears put where
 * Fred the Farmer's lie (3192, 3272, on the 435's table 12971). The harness used to point at the floor beneath, where its menu was empty.
 */
const shearsId = (): number => findItem('rs:shears')!.gameId;

describe('an item on a table', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: { x: 3191, y: 3272 } });
        ({ player, time } = await scene.begin());
        scene.world.findPlayer(scene.username)!.instance.spawnWorldItem({ itemId: shearsId(), amount: 1 }, new Position(3192, 3272, 0));
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is offered Take, and taken', async () => {
        const shears = (await player.look(4)).groundItems.find(item => item.id === shearsId())!;
        expect(shears).toBeDefined();
        expect((await player.menuFor(shears.ref)).options).toContain('Take');
        await player.click(shears.ref, 'Take');
        await time.advance(5);
        expect(scene.world.findPlayer(scene.username)!.inventory.has(shearsId())).toBe(true);
    });
});
