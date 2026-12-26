import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { hasRoomForSuit, losesHeart, metalOf, suitOf, suitsKept } from './animator';
import { SHOTS, shotAfter } from './catapult';
import { DEFENDERS, bestDefenderOf, nextDefender } from './cyclopes';
import { isRightFor } from './dummies';
import { isWarrior, strengthOfAPush } from './entrance';
import { steadiness } from './kegs';
import { worthOf, yardsFor } from './shot-put';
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

describe("the dummies' room", () => {
    it.each([
        ['stab', 'stab', 'controlled', true],
        ['stab', 'slash', 'accurate', false],
        ['controlled', 'stab', 'controlled', true],
        ['controlled', 'stab', 'aggressive', false],
        ['defensive', 'crush', 'defensive', true],
        ['crush', 'crush', 'accurate', true],
        // A bow is no way to whack anything
        ['crush', 'ranged', 'accurate', false],
    ] as const)('the %s one, struck with a %s blow, %s: %s', (kind, attackType, stance, right) => {
        expect(isRightFor(kind, { attackType, stance })).toBe(right);
    });
});

describe('the magical animators', () => {
    it('take a piece of any plain metal, and no other armour', () => {
        for (const metal of ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune'] as const) {
            expect(suitOf(metal).map(piece => metalOf(gameId(piece)))).toEqual([metal, metal, metal]);
        }
        expect(['rs:black_platebody_t', 'rs:white_platebody', 'rs:bucket'].map(key => metalOf(gameId(key)))).toEqual([
            undefined,
            undefined,
            undefined,
        ]);
    });

    it('run away only when nearly beaten, about one blow in five', () => {
        const runs = (left: number, of: number) => Array.from({ length: 5_000 }, () => losesHeart(left, of)).filter(Boolean).length;
        expect([runs(12, 120), runs(0, 120), runs(1, 10)]).toEqual([0, 0, 0]);
        expect(Math.abs(runs(11, 120) - 1_000)).toBeLessThan(200);
    });

    it('leaves nothing with Shanomi of a player who has lost nothing, and needs three places to give a suit back', () => {
        const withRoom = (slots: number): Player =>
            ({ savedMetadata: {}, inventory: { getOpenSlotCount: () => slots } }) as unknown as Player;
        expect(suitsKept(withRoom(3))).toEqual([]);
        expect([2, 3].map(slots => hasRoomForSuit(withRoom(slots)))).toEqual([false, true]);
    });
});

describe("Gamfred's catapult", () => {
    it('throws each of the other three after a shot, and never the same again', () => {
        for (const last of SHOTS) {
            const next = new Set(Array.from({ length: 200 }, () => shotAfter(last)));
            expect([...next].map(({ name }) => name).sort()).toEqual(
                SHOTS.filter(shot => shot !== last)
                    .map(({ name }) => name)
                    .sort(),
            );
        }
        expect(new Set(Array.from({ length: 200 }, () => shotAfter(null))).size).toBe(4);
    });

    it('has a defence for each shot, as the poster on the wall says', () => {
        expect(Object.fromEntries(SHOTS.map(({ name, by }) => [name, by]))).toEqual({
            'spiky ball': 'stab',
            'flung anvil': 'blunt',
            'slashing blades': 'slash',
            'magic missile': 'magic',
        });
    });
});

describe('the shot put', () => {
    it.each([
        // The two ends of the wiki's calculator: 99 Strength, rested, standing, dusted, the light one; and 50, spent, spinning, the heavy one
        [99, 100, 30, true, 18, 216, 14],
        [50, 5, 10, false, 22, 43, 1],
    ])('Strength %d with %d percent of energy', (strength, energy, adds, dusted, weight, worth, yards) => {
        expect(worthOf(strength, energy, adds, dusted, weight)).toBe(worth);
        expect(yardsFor(worth)).toBe(yards);
    });

    it.each([
        [57, 1],
        [58, 2],
        [109, 5],
        [110, 6],
        [189, 11],
        [215, 13],
    ])('worth %d goes %d yards', (worth, yards) => expect(yardsFor(worth)).toBe(yards));
});

describe("Jimmy's kegs", () => {
    it('stay up the less, the more there are and the more tired one is', () => {
        expect([steadiness(100, 1), steadiness(100, 5), steadiness(20, 5)]).toEqual([95, 75, -5]);
    });
});

describe("Kamfreena's cyclopes", () => {
    const having = (...held: number[]): Player =>
        ({
            hasItemInInventory: (id: number) => held.some(place => gameId(DEFENDERS[place]) === id),
            isItemEquipped: () => false,
        }) as unknown as Player;

    it('drop the defender after the best one had, bronze to somebody without, and rune again after rune', () => {
        expect([having(), having(0), having(2, 0), having(6)].map(player => nextDefender(bestDefenderOf(player)))).toEqual([0, 1, 3, 6]);
    });
});
