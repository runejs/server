import type { CombatModifierAction, combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import plugin, { DEMONBANE_MAX_HIT } from './demonbane.plugin';

jest.mock('./core/npc-details', () => ({ npcDetailsOf: (npc: { demon: boolean }) => ({ combat: { demon: npc.demon } }) }));
jest.mock('./core/weapons', () => ({
    wieldedWeapon: (player: { demonbane: boolean }) => ({ equipmentData: { weaponInfo: { demonbane: player.demonbane } } }),
}));

const handler = plugin.hooks![0].handler as combatModifierActionHandler;

const strike = (demonbane: boolean, demon: boolean): number[] => {
    const action = {
        stage: 'maxHit',
        combatType: 'melee',
        attackType: 'slash',
        attacker: { type: 'player', demonbane },
        defender: { type: 'npc', demon },
        multipliers: [],
    } as unknown as CombatModifierAction;
    handler(action);
    return action.multipliers;
};

describe('demonbane', () => {
    it('raises the max hit of Silverlight against a demon by three fifths', () => {
        expect(strike(true, true)).toEqual([DEMONBANE_MAX_HIT]);
    });

    it('does nothing for another weapon or another foe', () => {
        expect(strike(false, true)).toEqual([]);
        expect(strike(true, false)).toEqual([]);
    });
});
