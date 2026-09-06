import type { PlayerCommandAction } from '@engine/action/pipe/player-command.action';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { FULL_SPECIAL_ENERGY, setSpecialEnergy, specialEnergyOf } from '@plugins/combat/core/specials';
import plugin from './special-command.plugin';

describe('the special command', () => {
    it('refills the bar', () => {
        const player = createCombatActor('player').actor as unknown as Player;
        setSpecialEnergy(player, 250);
        const hook = plugin.hooks?.[0] as { handler: (action: PlayerCommandAction) => void };
        hook.handler({ player, command: 'spec', isConsole: false, args: {} });
        expect(specialEnergyOf(player)).toBe(FULL_SPECIAL_ENERGY);
    });
});
