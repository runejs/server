import type { CombatHit, CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './core/_testing';
import plugin from './hit-sounds.plugin';

jest.mock('./block-sounds', () => ({ blockSoundsOf: () => ['on the armour'] }));

/** What a player hears of a blow that did them no harm, and of one that did. */
describe('the sound of a blow on a player', () => {
    const [{ handler }] = plugin.hooks as unknown as { handler: (action: CombatHitAction) => void }[];

    const heard = (hit: Partial<CombatHit>, source: Actor | null = null): unknown[] => {
        const target = createCombatActor('player').actor as unknown as Player;
        const played: unknown[] = [];
        Object.assign(target, { playSound: (sound: unknown) => played.push(sound), appearance: { gender: 0 } });
        handler({ hit: { damage: 0, kind: 'miss', ...hit }, source, target });
        return played;
    };

    it('is on the armour for a blow that does nothing, whether somebody strikes it or a cart does', () => {
        expect(heard({}, createCombatActor('npc').actor as unknown as Actor)).toEqual(['on the armour']);
        expect(heard({ unowned: true })).toEqual(['on the armour']);
    });

    it('is none for what is no blow: a fall, a burn', () => {
        expect(heard({})).toEqual([]);
    });

    it('is a cry for whatever hurts', () => {
        expect(heard({ damage: 3, kind: 'hit' })).toHaveLength(1);
        expect(heard({ damage: 3, kind: 'hit', unowned: true })).toHaveLength(1);
    });
});
