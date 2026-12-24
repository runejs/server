import { type SkillTurn, skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import * as data from '../../../data/config/random-events.json';
import { LANDINGS } from './core/thrown';
import { giftFor } from './old-man.plugin';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    gameId: (key: string) => key,
}));

const { gifts, outOf } = data.oldMansGifts;

describe("the old man's gifts", () => {
    it('add up to the whole of the roll', () => {
        expect(gifts.reduce((sum, gift) => sum + gift.weight, 0)).toBe(outOf);
    });

    it('come as often as their odds say', () => {
        const given = Array.from({ length: outOf }, (_, roll) => giftFor(roll));
        const count = (item: string) => given.filter(each => String(each.itemId) === item).length;
        expect(count('rs:uncut_sapphire')).toBe(32);
        expect(count('rs:coins')).toBe(56);
        expect(count('rs:half_of_a_key')).toBe(1);
        expect(count('rs:half_of_a_key:987')).toBe(1);
        // Zybez has 20 to 650 coins, tip.it no numbers
        for (const { amount } of given.filter(each => String(each.itemId) === 'rs:coins')) {
            expect([80, 160, 240, 320, 640]).toContain(amount);
        }
    });

    it('ends with a fault rather than nothing given', () => {
        expect(() => giftFor(outOf)).toThrow();
    });
});

describe('where the ignored land', () => {
    it("is one of Lost City's 23 places, no two the same", () => {
        expect(LANDINGS).toHaveLength(23);
        expect(new Set(LANDINGS.map(({ at }) => at.key)).size).toBe(23);
    });
});

describe('a turn at a skill', () => {
    const asked = (answer: boolean): { taken: boolean; seen: SkillTurn[] } => {
        const seen: SkillTurn[] = [];
        const player = {
            actionPipeline: {
                call: async (_type: string, turn: SkillTurn, take: () => void) => {
                    seen.push(turn);
                    if (answer) {
                        take();
                    }
                },
            },
        };
        return { taken: skillTurnTaken(player as never, { work: 'cooking' }), seen };
    };

    it('is taken when something takes it, and is known at once', () => {
        expect(asked(true).taken).toBe(true);
        expect(asked(false).taken).toBe(false);
        expect(asked(true).seen[0].work).toBe('cooking');
    });
});
