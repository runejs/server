import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { showSpecial } from './specials';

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
