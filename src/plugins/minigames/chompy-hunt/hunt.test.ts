import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { retreat } from '@plugins/combat/core/retreat';
import { BIRD, isShotAt } from './hunt';

jest.mock('@engine/util/rng', () => ({ random: () => 0, randomBetween: (least: number) => least }));
jest.mock('@plugins/combat/core/retreat', () => ({ retreat: jest.fn() }));

describe('a chompy bird that is shot at', () => {
    const shotWith = (hitpointsLeft: number) => {
        jest.mocked(retreat).mockClear();
        const say = jest.fn();
        const bird = { type: 'npc', key: BIRD, say, skills: { hitpoints: { level: hitpointsLeft } } };
        void isShotAt({ hit: { damage: 1, kind: 'hit' }, source: { type: 'player' }, target: bird } as unknown as CombatHitAction);
        return [say.mock.calls.flat(), jest.mocked(retreat).mock.calls.length];
    };

    it('screeches and takes to its heels, where the blow leaves it alive', () => {
        expect(shotWith(1)).toEqual([['Screech!'], 1]);
    });

    it('does neither at the blow that kills it, though it has not begun to fall', () => {
        expect(shotWith(0)).toEqual([[], 0]);
    });
});
