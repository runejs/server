import type { Player } from '@engine/world/actor/player/player';
import { courseObstacle } from './obstacles';

/** A player as far as a lap needs: their save and their XP. */
const runner = () => {
    const gained: number[] = [];
    const player = { savedMetadata: {}, skills: { addExp: (_: string, xp: number) => gained.push(xp) } } as unknown as Player;
    return { player, gained, progress: () => (player.savedMetadata as Record<string, unknown>)['agility:course'] };
};

describe("an agility course's lap", () => {
    it('pays the lap bonus on the last obstacle of a lap run in order, and starts the next lap', () => {
        const { player, gained, progress } = runner();
        for (let obstacle = 1; obstacle <= 3; obstacle++) {
            courseObstacle(player, 'course', obstacle, 3, 39);
        }
        expect(gained).toEqual([39]);
        expect(progress()).toBe(0);
    });

    it('lets an obstacle be repeated without losing the lap', () => {
        const { player, gained } = runner();
        for (const obstacle of [1, 2, 2, 3]) {
            courseObstacle(player, 'course', obstacle, 3, 39);
        }
        expect(gained).toEqual([39]);
    });

    it('pays nothing for a lap with an obstacle skipped', () => {
        const { player, gained, progress } = runner();
        for (const obstacle of [1, 3]) {
            courseObstacle(player, 'course', obstacle, 3, 39);
        }
        expect(gained).toEqual([]);
        expect(progress()).toBe(1);
    });
});
