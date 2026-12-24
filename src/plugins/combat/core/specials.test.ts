import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { registerSpecialAttack, setSpecialArmed, setSpecialEnergy, showSpecial, strikesBetweenSwings } from './specials';

jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({ combat: { sounds: { defend: 77 } } }) }));

const actor = (kind: 'player' | 'npc') => {
    const { actor: made } = createCombatActor(kind);
    return Object.assign(made, { playGraphics: jest.fn(), playSound: jest.fn() });
};
const heard = (who: ReturnType<typeof actor>) => who.playSound.mock.calls.map(([sound]) => sound);

describe('how a special is shown', () => {
    it('has its graphic on the attacker, and its sound for both players', () => {
        const [attacker, target] = [actor('player'), actor('player')];
        showSpecial(attacker as unknown as Player, target, { animation: 1, graphic: 2, sound: 3 });
        expect(attacker.playAnimation).toHaveBeenCalledWith(1);
        expect(attacker.playGraphics).toHaveBeenCalledWith({ id: 2, delay: 0, height: 96 });
        expect([heard(attacker), heard(target)]).toEqual([[3], [3]]);
    });

    it('may have its graphic on whom it strikes, and another sound for them', () => {
        const [attacker, target] = [actor('player'), actor('player')];
        showSpecial(attacker as unknown as Player, target, { animation: 1, graphic: 2, onTarget: true, sound: 3, targetHears: 4 });
        expect(attacker.playGraphics).not.toHaveBeenCalled();
        expect(target.playGraphics).toHaveBeenCalledTimes(1);
        expect([heard(attacker), heard(target)]).toEqual([[3], [4]]);
    });

    it('makes an NPC cry out as a plain blow does', () => {
        const [attacker, target] = [actor('player'), actor('npc')];
        showSpecial(attacker as unknown as Player, target, { animation: 1, graphic: 2, sound: 3 });
        expect(heard(attacker)).toEqual([3, 77]);
    });
});

describe('a special made between swings', () => {
    const wielding = (key: string, energy: number, armed: boolean): Player => {
        const player = actor('player') as unknown as Player;
        const item = { equipmentData: { weaponInfo: { special_attack: { key, energy: 50 } } } };
        jest.spyOn(jest.requireActual<typeof import('./weapons')>('./weapons'), 'wieldedWeapon').mockReturnValue(item as never);
        setSpecialEnergy(player, energy);
        setSpecialArmed(player, armed);
        return player;
    };

    beforeAll(() => {
        registerSpecialAttack('test:quick', () => undefined, { betweenSwings: true });
        registerSpecialAttack('test:plain', () => undefined);
    });
    afterEach(() => jest.restoreAllMocks());

    it.each([
        ['armed, with the energy for it', 'test:quick', 500, true, true],
        ['not armed', 'test:quick', 500, false, false],
        ['with too little energy', 'test:quick', 490, true, false],
        ['any other special', 'test:plain', 1000, true, false],
    ])('%s', (_name, key, energy, armed, now) => {
        expect(strikesBetweenSwings(wielding(key, energy, armed))).toBe(now);
    });
});
