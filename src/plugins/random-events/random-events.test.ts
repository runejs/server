import { readFileSync } from 'fs';
import { type SkillTurnActionHook, type SkillWork, skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { actionHookMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';
import * as data from '../../../data/config/random-events.json';
import { guardianFor } from './core/guardians';
import { giftFor } from './core/rewards';
import { LANDINGS } from './core/thrown';
import { AXE_TOOLS, PICKAXE_TOOLS } from './core/tools';
import { CONTENTS } from './mystery-box.plugin';
import { question } from './quiz-master.plugin';
import { SNACKS } from './sandwich-lady.plugin';

jest.mock('@engine/config/item-keys', () => ({
    ...jest.requireActual('@engine/config/item-keys'),
    gameId: (key: string) => key,
}));

const { gifts, outOf } = data.gifts;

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
            expect([80, 160, 240, 320, 480, 640]).toContain(amount);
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
    const player = {} as Player;
    const hook = (works: SkillWork | undefined, handler: () => boolean): SkillTurnActionHook => ({ type: 'skill_turn', works, handler });

    beforeEach(() => {
        actionHookMap.skill_turn = [];
    });

    it("is the skill's own when nothing asks for it", () => {
        expect(skillTurnTaken(player, { work: 'cooking' })).toBe(false);
    });

    it('is taken by the first that wants it, and the rest are not asked', () => {
        const last = jest.fn(() => true);
        actionHookMap.skill_turn = [
            hook('mining', () => true),
            hook(undefined, () => false),
            hook('cooking', () => true),
            hook(undefined, last),
        ];
        expect(skillTurnTaken(player, { work: 'cooking' })).toBe(true);
        expect(last).not.toHaveBeenCalled();
        expect(skillTurnTaken(player, { work: 'flax' })).toBe(true);
        expect(last).toHaveBeenCalledTimes(1);
    });

    it('goes on when what asks for it fails', () => {
        const error = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        actionHookMap.skill_turn = [
            hook(undefined, () => {
                throw new Error('a fault of an event');
            }),
        ];
        expect(skillTurnTaken(player, { work: 'cooking' })).toBe(false);
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });
});

describe('a guardian', () => {
    const SIX = [14, 29, 49, 79, 120, 159];

    it.each([
        [3, 14],
        [10, 14],
        [11, 29],
        [20, 29],
        [21, 49],
        [40, 49],
        [41, 79],
        [60, 79],
        [61, 120],
        [90, 120],
        [91, 159],
        [126, 159],
    ])("comes to a player of level %i at level %i, by Zybez's table", (combat, guardian) => {
        expect(guardianFor(combat, SIX)).toBe(guardian);
    });
});

describe('a tool', () => {
    it('is known whole, broken and by its head, six pickaxes and eight axes', () => {
        expect(PICKAXE_TOOLS).toHaveLength(6);
        expect(AXE_TOOLS).toHaveLength(8);
        const registry = JSON.stringify(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
        for (const { whole, broken, head } of [...PICKAXE_TOOLS, ...AXE_TOOLS]) {
            for (const key of [whole, broken, head]) {
                expect(registry).toContain(`"${key}":`);
            }
        }
    });
});

describe("the quiz's questions", () => {
    it('show two of a kind and one of another, and know which', () => {
        const kindOf = (thing: string): number => Math.floor((Number(thing.split('_')[1]) - 6189) / 2);
        const places = new Set<number>();
        for (let asked = 0; asked < 300; asked++) {
            const { shown, odd } = question();
            expect(new Set(shown).size).toBe(3);
            const [one, other] = shown.filter((_, place) => place !== odd).map(kindOf);
            expect(one).toBe(other);
            expect(kindOf(shown[odd])).not.toBe(one);
            places.add(odd);
        }
        expect([...places].sort()).toEqual([0, 1, 2]);
    });
});

describe('the mystery box', () => {
    it('has twelve things, all of them known', () => {
        const registry = JSON.stringify(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
        expect(CONTENTS).toHaveLength(12);
        for (const { item } of CONTENTS) {
            expect(registry).toContain(`"${item}":`);
        }
    });
});

describe("the sandwich lady's tray", () => {
    it('has seven snacks, all of them known', () => {
        const registry = JSON.stringify(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
        expect(SNACKS.size).toBe(7);
        for (const { item } of SNACKS.values()) {
            expect(registry).toContain(`"${item}":`);
        }
    });
});
