import type { Player } from '@engine/world/actor/player/player';
import { evenIfTheyLeave } from './even-if-they-leave';

describe('what a player is owed for something taken', () => {
    const listeners = new Set<() => void>();
    const player = {
        onLogout: (listener: () => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    } as unknown as Player;
    const leaves = () => [...listeners].forEach(listener => listener());

    beforeEach(() => listeners.clear());

    it('is given when its time comes, and not again as they leave', () => {
        const gives = jest.fn();
        const give = evenIfTheyLeave(player, gives);
        expect(gives).not.toHaveBeenCalled();
        give();
        leaves();
        expect(gives).toHaveBeenCalledTimes(1);
        expect(listeners.size).toBe(0);
    });

    it('is given as they leave, and not again when its time comes', () => {
        const gives = jest.fn();
        const give = evenIfTheyLeave(player, gives);
        leaves();
        expect(gives).toHaveBeenCalledTimes(1);
        give();
        expect(gives).toHaveBeenCalledTimes(1);
    });
});
