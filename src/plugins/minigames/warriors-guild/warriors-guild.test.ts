import type { Player } from '@engine/world/actor/player/player';
import { isWarrior, strengthOfAPush } from './entrance';
import { earnKegTokens, earnTokens, kegTokens, payTokens, tokensEarned, writeKegsIn } from './tokens';

const levels = (attack: number, strength: number, boosted = 0): Player =>
    ({
        skills: {
            getLevel: (skill: string, real?: boolean) => (skill === 'attack' ? attack : strength) + (real ? 0 : boosted),
        },
    }) as unknown as Player;

describe("the Warriors' Guild's front door", () => {
    it.each([
        [65, 65, true],
        [99, 31, true],
        [64, 65, false],
        // 99 in one of them is no way in of its own in 2006
        [99, 30, false],
    ])('with Attack %d and Strength %d: %s', (attack, strength, opens) => {
        expect(isWarrior(levels(attack, strength))).toBe(opens);
    });

    it('goes by the real levels, not by a potion', () => {
        expect(isWarrior(levels(60, 60, 20))).toBe(false);
    });
});

describe('a push at the heavy doors', () => {
    it('is worth up to 11 at the northern one, and never more than 1 at the southern', () => {
        const pushes = (isNorthern: boolean) => Array.from({ length: 2_000 }, () => strengthOfAPush(isNorthern));
        expect([Math.min(...pushes(true)), Math.max(...pushes(true))]).toEqual([0, 11]);
        expect([Math.min(...pushes(false)), Math.max(...pushes(false))]).toEqual([0, 1]);
    });
});

describe("the guild's book of tokens", () => {
    const player = (fits = true) => {
        const given: number[] = [];
        const them = {
            savedMetadata: {},
            giveItem: ({ amount }: { amount: number }) => {
                if (fits) {
                    given.push(amount);
                }
                return fits;
            },
        } as unknown as Player;
        return { them, given };
    };

    it('adds up, is paid out once, and is empty then', () => {
        const { them, given } = player();
        earnTokens(them, 2);
        earnTokens(them, 5);
        payTokens(them);
        payTokens(them);
        expect([given, tokensEarned(them)]).toEqual([[7], 0]);
    });

    it('keeps what did not fit into the pack', () => {
        const { them, given } = player(false);
        earnTokens(them, 7);
        payTokens(them);
        expect([given, tokensEarned(them)]).toEqual([[], 7]);
    });

    it("has the kegs' tokens in it only once Jimmy has written them in", () => {
        const { them } = player();
        earnTokens(them, 1);
        earnKegTokens(them, 10);
        expect([tokensEarned(them), kegTokens(them)]).toEqual([1, 10]);
        writeKegsIn(them);
        expect([tokensEarned(them), kegTokens(them)]).toEqual([11, 0]);
    });
});
