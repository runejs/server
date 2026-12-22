import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { SKULL_TICKS, clearSkull, isSkulled, restoreSkull, skull } from './skull';

const skulledPlayer = () => {
    const harness = createCombatActor('player');
    const player = Object.assign(harness.actor, { skullIcon: -1 }) as unknown as Player;
    return { ...harness, player };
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
        const { player, advance } = skulledPlayer();
        // Skulled between ticks: the count starts with the coming tick
        skull(player, 3);
        await advance(3);
        expect(player.savedMetadata.skullTicks).toBe(1);
        expect(isSkulled(player)).toBe(true);
        await advance(2);
        expect(isSkulled(player)).toBe(false);
        expect(player.skullIcon).toBe(-1);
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
