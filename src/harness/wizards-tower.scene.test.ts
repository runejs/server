import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Wizards' Tower ladders land where 2004Scape's scripts put the player, whichever side of the ladder they
 * climbed from: down to 3104,9576 in the cellar, and up to 3105,3162 in the tower.
 */
describe("the Wizards' Tower ladders", () => {
    const LADDER_DOWN = { id: 2147, x: 3104, y: 3162 };
    const LADDER_UP = { id: 2148, x: 3103, y: 9576 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let wentDown: { x: number; y: number; level: number } | null;
    let cameUp: { x: number; y: number; level: number } | null;

    /**
     * Clicks the ladder and advances until the player is somewhere else than a step away: where they landed.
     */
    const climb = async (ladder: { id: number; x: number; y: number }, option: string) => {
        const entity = (await player.look(8)).entities.find(
            e => e.type === 'object' && e.id === ladder.id && e.at.x === ladder.x && e.at.y === ladder.y,
        );
        if (!entity) {
            return null;
        }
        await player.click(entity.ref, option);
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const { self } = await player.look(0);
            if (Math.abs(self.position.y - ladder.y) > 100) {
                await time.advance(2);
                const settled = (await player.look(0)).self;
                return { ...settled.position, level: settled.level };
            }
        }
        return null;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 37 });
        // North of the tower's ladder, one of the four sides it is climbed from
        scene.placePlayer({ at: { x: 3104, y: 3163 } });
        ({ player, time } = await scene.begin());

        wentDown = await climb(LADDER_DOWN, 'Climb-down');
        cameUp = await climb(LADDER_UP, 'Climb-up');
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('climbs down into the cellar, east of its ladder, from the north side of the tower’s', () => {
        expect(wentDown).toEqual({ x: 3104, y: 9576, level: 0 });
    });

    it('climbs back up into the tower, east of its ladder', () => {
        expect(cameUp).toEqual({ x: 3105, y: 3162, level: 0 });
    });
});
