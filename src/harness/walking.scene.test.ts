import { PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * Walking by the minimap: the way a player covers ground the viewport cannot show.
 */
describe('walking by the minimap', () => {
    const SEED = 11;
    const START = { x: 3222, y: 3218 };
    const TARGET = { x: 3226, y: 3212 };

    let scene: Scene;
    let player: PlayerChannel;
    let click: Awaited<ReturnType<PlayerChannel['clickMinimap']>>;
    let arrived: { x: number; y: number };
    let ticksWalking: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START });
        const begun = await scene.begin();
        player = begun.player;
        click = await player.clickMinimap(TARGET.x, TARGET.y);
        const walk = await begun.time.advance(12);
        ticksWalking = walk.observations.filter(o => o.type === 'self.moved').length;
        arrived = (await player.look()).self.position;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('clicked inside the minimap', () => {
        expect(click.screen.x).toBeGreaterThanOrEqual(575);
        expect(click.screen.x).toBeLessThan(721);
        expect(click.screen.y).toBeGreaterThanOrEqual(9);
        expect(click.screen.y).toBeLessThan(160);
    });

    it('arrives on the clicked tile', () => {
        expect(arrived).toEqual(TARGET);
    });

    it('takes one tick per tile', () => {
        expect(ticksWalking).toBe(6);
    });
});
