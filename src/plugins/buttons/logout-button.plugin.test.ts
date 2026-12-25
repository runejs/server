import type { ButtonAction } from '@engine/action/pipe/button.action';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { rememberAttack } from '@plugins/combat/core/combat-state';
import { handler } from './logout-button.plugin';

jest.mock('@engine/config/config-handler', () => ({ findNpc: jest.fn(), findItem: jest.fn(), widgets: { logoutTab: 182 } }));

describe('the log-out button after a hit', () => {
    let said: jest.Mock;
    /** Whether a click played so many ticks after the hit logs the player out. */
    const letsGo = async (after: number): Promise<boolean> => {
        const player = createCombatActor('player');
        const logout = jest.fn();
        Object.assign(player.actor, { logout, comesToAnEnd: () => Promise.resolve() });
        said = player.actor.sendMessage as jest.Mock;
        await player.advance(1);
        rememberAttack(player.actor, createCombatActor('npc').actor, 1);
        // The click comes between ticks, ahead of the one it is played in
        await player.advance(after - 1);
        await handler({ player: player.actor } as unknown as ButtonAction);
        return logout.mock.calls.length > 0;
    };

    it('refuses for sixteen ticks, and no longer', async () => {
        expect(await letsGo(15)).toBe(false);
        expect(said).toHaveBeenCalledWith("You can't logout until 10 seconds after the end of combat.");
        expect(await letsGo(16)).toBe(true);
    });
});
