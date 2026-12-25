import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { SKULL_TICKS, clearSkull, isSkulled, restoreSkull, skull } from './skull';

const waiting: (() => void)[] = [];
jest.mock('@engine/world', () => ({
    activeWorld: { ticks: jest.fn(() => new Promise<void>(resolve => waiting.push(resolve))) },
}));

const skulledPlayer = () => {
    const closeAllSlots = jest.fn();
    const { actor } = createCombatActor('player');
    const player = Object.assign(actor, { skullIcon: -1, interfaceState: { closeAllSlots } }) as unknown as Player;
    return { player, closeAllSlots };
};

/** The world's ticks go by. */
const advance = async (ticks: number): Promise<void> => {
    for (let tick = 0; tick < ticks; tick++) {
        waiting.splice(0).forEach(resolve => resolve());
        await new Promise(setImmediate);
    }
};

describe('the skull', () => {
    it('goes on for twenty minutes and shows over the head', () => {
        const { player } = skulledPlayer();
        skull(player);
        expect(isSkulled(player)).toBe(true);
        expect(player.skullIcon).toBe(0);
        expect(player.savedMetadata.skullTicks).toBe(SKULL_TICKS);
        expect(player.updateFlags.appearanceUpdateRequired).toBe(true);
    });

    it('counts down a tick at a time and comes off when it runs out', async () => {
        const { player } = skulledPlayer();
        skull(player, 3);
        await advance(2);
        expect(player.savedMetadata.skullTicks).toBe(1);
        expect(isSkulled(player)).toBe(true);
        await advance(1);
        expect(isSkulled(player)).toBe(false);
        expect(player.skullIcon).toBe(-1);
    });

    it('closes no window of theirs as it counts', async () => {
        const { player, closeAllSlots } = skulledPlayer();
        skull(player, 10);
        await advance(5);
        expect(player.savedMetadata.skullTicks).toBe(5);
        expect(closeAllSlots).not.toHaveBeenCalled();
    });

    it('stops counting for one who has left the world', async () => {
        const { player } = skulledPlayer();
        skull(player, 10);
        await advance(2);
        Object.assign(player, { hasLeft: true });
        await advance(5);
        expect(player.savedMetadata.skullTicks).toBe(8);
    });

    it('is cleared outright, and restored from what was saved', () => {
        const { player } = skulledPlayer();
        skull(player);
        clearSkull(player);
        expect(isSkulled(player)).toBe(false);
        expect(player.skullIcon).toBe(-1);

        player.savedMetadata.skullTicks = 5;
        restoreSkull(player);
        expect(player.skullIcon).toBe(0);
        expect(player.savedMetadata.skullTicks).toBe(5);
    });
});
