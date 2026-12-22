import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Lumbridge has the Lumbridge Guide (2244) by the castle, where Lost City 377's map places him (3232,3233), and not
 * Tutorial Island's RuneScape Guide (945), whom a hand spawn used to put there; he is back on his island (3094,3107).
 */
describe('the guides', () => {
    const LUMBRIDGE_GUIDE = 2244;
    const RUNESCAPE_GUIDE = 945;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;

    const guidesAround = async (x: number, y: number): Promise<{ id: number; at: string }[]> => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
        return (await player.look(12)).entities
            .filter(e => e.type === 'npc' && (e.id === LUMBRIDGE_GUIDE || e.id === RUNESCAPE_GUIDE))
            .map(e => ({ id: e.id ?? -1, at: `${e.at.x},${e.at.y}` }));
    };

    let lumbridge: { id: number; at: string }[];
    let tutorialIsland: { id: number; at: string }[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2244, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3231, y: 3236 } });
        ({ player, time } = await scene.begin());
        lumbridge = await guidesAround(3231, 3236);
        tutorialIsland = await guidesAround(3094, 3109);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the Lumbridge Guide by Lumbridge castle, and no RuneScape Guide', () => {
        expect(lumbridge).toEqual([{ id: LUMBRIDGE_GUIDE, at: expect.any(String) }]);
    });

    it('has the RuneScape Guide on Tutorial Island', () => {
        expect(tutorialIsland.map(guide => guide.id)).toEqual([RUNESCAPE_GUIDE]);
    });
});
