import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Two church altars that were dead: Entrana's, which shows as another by a varbit, and Witchaven's, whose option is Pray. */
describe('altars', () => {
    const PRAYER = 43;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4 });
        scene.placePlayer({ at: { x: 2853, y: 3347 }, skills: { prayer: PRAYER } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['Entrana', 'Pray-at', { x: 2853, y: 3348 }, { x: 2853, y: 3347 }],
        ['Witchaven', 'Pray', { x: 2728, y: 3282 }, { x: 2727, y: 3282 }],
    ])("recharge Prayer at %s's church", async (_where, option, altar, beside) => {
        self().teleport(new Position(beside.x, beside.y, 0));
        self().skills.setLevel('prayer', 1);
        await time.advance(3);
        expect(self().skills.getLevel('prayer')).toBe(1);
        const { entities } = await player.look(4);
        const { ref } = entities.find(
            ({ type, at, options }) => type === 'object' && at.x === altar.x && at.y === altar.y && options.includes(option),
        )!;
        await player.click(ref, option);
        const seen = (await time.advance(5)).observations;
        expect(self().skills.getLevel('prayer')).toBe(PRAYER);
        expect(seen.some(({ type, id }) => type === 'self.animation' && id === 645)).toBe(true);
    });
});
