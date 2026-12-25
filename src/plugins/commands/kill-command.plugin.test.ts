import type { PlayerCommandAction } from '@engine/action/pipe/player-command.action';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { combatStateOf, hitpointsOf } from '@plugins/combat/core/combat-state';
import plugin from './kill-command.plugin';

const findPlayer = jest.fn();
jest.mock('@engine/world', () => ({ activeWorld: { findPlayer: (name: string) => findPlayer(name) } }));
jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));

const run = (player: Player, name = '') => {
    const hook = plugin.hooks?.[0] as { handler: (action: PlayerCommandAction) => void };
    hook.handler({ player, command: 'kill', isConsole: false, args: { name } });
};

describe('the kill command', () => {
    beforeEach(() => {
        findPlayer.mockReset();
    });

    it('should kill the player who typed it, with no name given', async () => {
        const who = createCombatActor('player');
        const player = who.actor as unknown as Player;

        run(player);

        expect(hitpointsOf(player)).toBe(0);
        expect(combatStateOf(player).dying).toBe(true);
        await who.advance(5);
        expect(who.actor.playAnimation).toHaveBeenCalledWith(836);
    });

    it('should kill the named player, and not the one typing', () => {
        const admin = createCombatActor('player');
        const victim = createCombatActor('player');
        findPlayer.mockReturnValue(victim.actor);

        run(admin.actor as unknown as Player, 'bob');

        expect(findPlayer).toHaveBeenCalledWith('bob');
        expect(combatStateOf(victim.actor).dying).toBe(true);
        expect(combatStateOf(admin.actor).dying).toBe(false);
    });

    it('should say so when nobody of that name is online', () => {
        const admin = createCombatActor('player');
        findPlayer.mockReturnValue(null);

        run(admin.actor as unknown as Player, 'nobody');

        expect(admin.actor.sendMessage).toHaveBeenCalledWith('There is no player called nobody online.');
        expect(combatStateOf(admin.actor).dying).toBe(false);
    });
});
