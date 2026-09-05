import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Two players in one scene, each through their own client in the same lockstep: they see each other by name,
 * one walks and the other watches it happen, and the truth knows both.
 */
describe('two players in Lumbridge', () => {
    const SEED = 41;
    const FIRST = { x: 3222, y: 3218 };
    const SECOND = { x: 3224, y: 3218 };

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: FIRST });
        scene.placeSecondPlayer({ at: SECOND, skills: { attack: 10 } });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    // The client shows names capitalised.
    const named = (name: string) => (entity: { type: string; name: string | null }) =>
        entity.type === 'player' && entity.name?.toLowerCase() === name;

    it('sees each other', async () => {
        const seenByFirst = (await player.look(4)).entities.find(named(scene.secondUsername));
        const seenBySecond = (await second.look(4)).entities.find(named(scene.username));
        expect(seenByFirst?.at).toEqual(SECOND);
        expect(seenBySecond?.at).toEqual(FIRST);
    });

    it('lets the second walk while the first watches', async () => {
        await second.walkTo(SECOND.x, SECOND.y + 3);
        const both = await time.advanceAll(5);
        expect(both[1].some(observation => observation.type === 'self.moved')).toBe(true);
        const seen = (await player.look(6)).entities.find(named(scene.secondUsername));
        expect(seen?.at).toEqual({ x: SECOND.x, y: SECOND.y + 3 });
        expect(scene.truthOf(scene.secondUsername).player.position).toEqual({ x: SECOND.x, y: SECOND.y + 3, level: 0 });
    });

    it('placed the second with its own levels', () => {
        expect(scene.truthOf(scene.secondUsername).player.skills.attack.level).toBe(10);
    });
});
