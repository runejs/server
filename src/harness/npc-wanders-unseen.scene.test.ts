import type { Npc } from '@engine/world/actor/npc';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * One of the map's own stands still while nobody is within twelve tiles, to spare the world the work; one in an instance goes about whoever
 * sees it. Of 38 brawlers recorded in Pest Control (OSRS 4014, 4028, 4029) nine in ten had taken a step within eleven ticks.
 */
describe('an NPC that wanders, with the player thirty tiles off', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const FAR = { x: 3222, y: 3248 };
    let scene: Scene;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** How many of a hundred ticks it has moved in. */
    const steps = async (npc: Npc): Promise<number> => {
        let taken = 0;
        for (let tick = 0; tick < 100; tick++) {
            const before = npc.position.copy();
            await time.advance(1);
            taken += Number(!npc.position.equals(before));
        }
        return taken;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 57 });
        scene.placePlayer({ at: PLAYER });
        ({ time } = await scene.begin());
    }, 180_000);

    afterAll(() => scene.destroy());

    it('stands still on the map', async () => {
        const goblin = await scene.world.spawnNpc('rs:goblin', new Position(FAR.x, FAR.y, 0), 'SOUTH', 4, null, { respawn: false });
        expect(await steps(goblin)).toBe(0);
        goblin.despawn();
    }, 60_000);

    it('goes about in an instance', async () => {
        const instance = new WorldInstance('wanders-unseen');
        self().instance = instance;
        const goblin = await scene.world.spawnNpc('rs:goblin', new Position(FAR.x, FAR.y, 0), 'SOUTH', 4, instance, { respawn: false });
        expect(await steps(goblin)).toBeGreaterThan(5);
    }, 60_000);
});
