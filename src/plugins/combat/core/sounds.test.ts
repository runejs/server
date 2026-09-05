import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import type { AttackStyle } from './attack-styles';
import { playFightSound, swingSoundOf } from './sounds';

jest.mock('./weapons', () => ({ wieldedWeapon: jest.fn(() => null) }));
jest.mock('./attack-styles', () => ({
    selectedStyle: jest.fn(() => ({ table: { sounds: { stab: 211, slash: 209 } } })),
}));
import { wieldedWeapon } from './weapons';

const style = (attackType: string, sound?: number): AttackStyle =>
    ({ name: 'Stab', button: 0, varp: 0, stance: 'accurate', attackType, animation: 'stab', sound }) as AttackStyle;

describe('swing sounds', () => {
    it('come from the weapon style by attack type', () => {
        const player = createCombatActor('player').actor as unknown as Player;
        expect(swingSoundOf(player, style('stab'))).toBe(211);
        expect(swingSoundOf(player, style('crush'))).toBeUndefined();
    });

    it('let the style and then the weapon override', () => {
        const player = createCombatActor('player').actor as unknown as Player;
        expect(swingSoundOf(player, style('crush', 222))).toBe(222);
        (wieldedWeapon as jest.Mock).mockReturnValueOnce({ equipmentData: { weaponInfo: { attack_sound: 183 } } });
        expect(swingSoundOf(player, style('slash'))).toBe(183);
    });
});

describe('playFightSound', () => {
    it('reaches the players among the hearers only, once each, and nothing for no sound', () => {
        const player = createCombatActor('player').actor;
        const npc = createCombatActor('npc').actor;
        const play = jest.fn();
        Object.assign(player, { playSound: play });
        playFightSound([player, npc], 55, 20);
        expect(play).toHaveBeenCalledTimes(1);
        expect(play).toHaveBeenCalledWith(55, 1, 20);
        playFightSound([player], undefined);
        expect(play).toHaveBeenCalledTimes(1);
    });
});
