import type { Player } from '@engine/world/actor/player/player';
import { MOST, earn, loseAll, pointsOf } from './points';

const mockRefreshed = jest.fn();
jest.mock('./hat', () => ({ refreshHat: (...args: unknown[]) => mockRefreshed(...args) }));

describe('Pizazz Points', () => {
    const newPlayer = (): Player => ({ savedMetadata: {} }) as unknown as Player;

    it('are kept in the save, each kind by itself, and have the hat show them', () => {
        const player = newPlayer();
        expect(earn(player, 'telekinetic', 2)).toBe(2);
        earn(player, 'telekinetic', 8);
        earn(player, 'graveyard', 1);
        expect(pointsOf(player)).toEqual({ telekinetic: 10, alchemist: 0, enchantment: 0, graveyard: 1 });
        // As a save has them
        expect(JSON.parse(JSON.stringify(player.savedMetadata)).mageTrainingArena.points).toEqual(pointsOf(player));
        expect(mockRefreshed).toHaveBeenCalledTimes(3);
    });

    it('stop at what a hat holds, and are all lost with it', () => {
        const player = newPlayer();
        earn(player, 'telekinetic', MOST.telekinetic - 1);
        expect(earn(player, 'telekinetic', 2)).toBe(1);
        expect(earn(player, 'telekinetic', 2)).toBe(0);
        expect(pointsOf(player).telekinetic).toBe(4_000);
        loseAll(player);
        expect(pointsOf(player)).toEqual({ telekinetic: 0, alchemist: 0, enchantment: 0, graveyard: 0 });
    });
});
