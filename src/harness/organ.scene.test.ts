import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The organ upstairs in Tutorial Island's chapel plays one of the two church pieces (plans: tutorial-island.md C15). */
describe('a church organ', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        scene.placePlayer({ at: { x: 3118, y: 3106 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('plays church music, up the stairs by the chapel', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        const click = async (name: string, option: string): Promise<void> => {
            const thing = (await player.look(16)).entities.find(entity => entity.name === name && entity.options.includes(option))!;
            await clickInView(player, time, thing.ref, option);
            await time.advance(20);
        };
        await click('Staircase', 'Climb-up');
        expect(self.position.level).toBe(1);
        await click('Church organ', 'Play');
        expect([39, 40]).toContain((await player.music()).song);
        await click('Staircase', 'Climb-down');
        expect(self.position.level).toBe(0);
    });
});
