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
    let arrivedServer: { x: number; y: number; level: number };
    let midwayClient: { x: number; y: number };
    let midwayServer: { x: number; y: number; level: number };
    let ticksWalking: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START });
        const begun = await scene.begin();
        player = begun.player;
        click = await player.clickMinimap(TARGET.x, TARGET.y);
        const firstLeg = await begun.time.advance(3);
        midwayClient = (await player.look()).self.position;
        midwayServer = scene.truth().player.position;
        const secondLeg = await begun.time.advance(9);
        ticksWalking = [...firstLeg.observations, ...secondLeg.observations].filter(o => o.type === 'self.moved').length;
        arrived = (await player.look()).self.position;
        arrivedServer = scene.truth().player.position;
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

    it('is where the server says it is once it has arrived', () => {
        expect({ x: arrivedServer.x, y: arrivedServer.y }).toEqual(arrived);
    });

    it('is where the server says it is while still walking', () => {
        expect({ x: midwayServer.x, y: midwayServer.y }).toEqual(midwayClient);
    });
});
