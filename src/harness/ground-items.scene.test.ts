import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Items on the ground appear and go for every player whose client draws the tile, not only those standing close:
 * a client is kept in step with the chunks around its own, and an item that comes or goes there must reach it.
 */
describe('ground items seen from across the courtyard', () => {
    const BONES = 526;
    const PLAYER_AT = { x: 2758, y: 3490 };
    // Four tiles off, and twelve: both well inside what the client draws
    const NEAR = new Position(2758, 3486, 0);
    const FAR = new Position(2758, 3502, 0);
    // Across the courtyard from the near item, fourteen tiles off
    const ACROSS = { x: 2758, y: 3500 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const seen: Record<string, boolean> = {};

    const bonesAt = async (at: Position): Promise<boolean> =>
        (await player.look(20)).groundItems.some(item => item.id === BONES && item.at.x === at.x && item.at.y === at.y);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        scene.placePlayer({ at: PLAYER_AT });
        ({ player, time } = await scene.begin());

        const world = scene.world.globalInstance;
        const near = world.spawnWorldItem(BONES, NEAR);
        const far = world.spawnWorldItem(BONES, FAR);
        await time.advance(2);
        seen.nearAppeared = await bonesAt(NEAR);
        seen.farAppeared = await bonesAt(FAR);

        world.despawnWorldItem(far);
        await player.walkTo(ACROSS.x, ACROSS.y);
        await time.advance(12);
        seen.nearStillThere = await bonesAt(NEAR);
        world.despawnWorldItem(near);
        await time.advance(2);
        seen.nearGoneFromAfar = !(await bonesAt(NEAR));
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('shows an item that appears close by', () => {
        expect(seen.nearAppeared).toBe(true);
    });

    it('shows an item that appears twelve tiles off', () => {
        expect(seen.farAppeared).toBe(true);
    });

    it('takes away an item that goes while the player is fourteen tiles off', () => {
        expect(seen.nearStillThere).toBe(true);
        expect(seen.nearGoneFromAfar).toBe(true);
    });
});
