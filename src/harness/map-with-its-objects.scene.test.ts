import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Whoever is taken to another place sees it as it is in the tick they arrive: what somebody has put there, and what lies on the ground, comes
 * with the map and not a tick after it.
 */
describe('a map comes with what has changed on it', () => {
    const TREE = 1276;
    const BONES = 526;
    /** The cows' field, and a floor above the ground in another map: the client takes a change to be on the floor it has the player on. */
    const PLACES: [name: string, at: Position][] = [
        ['a field', new Position(3252, 3284, 0)],
        ['a floor above', new Position(3208, 3217, 1)],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7 });
        scene.placePlayer({ at: { x: 3093, y: 3493 } });
        ({ player, time } = await scene.begin());
        const { globalInstance } = scene.world;
        for (const [, { x, y, level }] of PLACES) {
            globalInstance.spawnGameObject({ objectId: TREE, x: x + 2, y, level, type: 10, orientation: 0 } as LandscapeObject);
            globalInstance.spawnWorldItem(BONES, new Position(x + 1, y, level));
        }
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(PLACES)('at %s', async (_name, at) => {
        scene.world.findPlayer(scene.username)!.teleport(at.copy());
        const { observations } = await time.advance(1);
        expect(observations.map(({ type }) => type)).toContain('message.LoadStandardRegion');

        const { entities } = await player.look(6);
        const seen = entities.map(({ id, at: { x, y } }) => `${id} ${x},${y}`);
        expect(seen).toContain(`${TREE} ${at.x + 2},${at.y}`);
        expect(seen).toContain(`${BONES} ${at.x + 1},${at.y}`);
    });
});
