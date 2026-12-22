import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What tip.it's bestiary of October 2006 and the OSRS wiki put right in our imported monsters, in the world: the skeletons'
 * hitpoints, a wolf that leaves its bones and no quest's, and Draynor Manor's ghosts, which attack first.
 */
const AT = { x: 3222, y: 3218 };

describe('monsters as in October 2006', () => {
    let scene: Scene;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const spawn = (key: string, dx: number): Promise<Npc> =>
        scene.world.spawnNpc(key, new Position(AT.x + dx, AT.y, 0), 'WEST', 0, null, { respawn: false });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 773 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 1 }, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(AT);
        ({ time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('gives the level 21 and 22 skeletons their own hitpoints', async () => {
        const [level21, level22] = [await spawn('rs:skeleton:91', 8), await spawn('rs:skeleton', 9)];
        expect([hitpointsOf(level21), hitpointsOf(level22)]).toEqual([24, 29]);
        for (const skeleton of [level21, level22]) scene.world.deregisterNpc(skeleton);
    });

    it("has a wolf leave its bones, and not the Odd Old Man's", async () => {
        const wolf = await spawn('rs:wolf', 1);
        const dropped = jest.spyOn(wolf.instance, 'spawnWorldItem');
        setHitpoints(wolf, 1);
        dealDamage(wolf, { source: me(), damage: 1 });
        await time.advance(10);
        const items = dropped.mock.calls.map(([item]) => (typeof item === 'number' ? item : item.itemId));
        dropped.mockRestore();
        expect(items).toContain(gameId('rs:bones_wolf'));
        expect(items).not.toContain(gameId('rs:wolf_bone'));
    });

    it('has a manor ghost attack a player who only stands by', async () => {
        const ghost = await spawn('rs:ghost:104', 1);
        let struck = false;
        for (let tick = 0; tick < 15 && !struck; tick++) {
            struck = (await time.advance(1)).observations.some(o => o.type === 'npc.animation' && o.index === ghost.worldIndex);
        }
        expect(struck).toBe(true);
    });
});
