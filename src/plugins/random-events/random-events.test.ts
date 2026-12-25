import { readFileSync } from 'fs';
import { type SkillTurnActionHook, type SkillWork, skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { actionHookMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { detourNextLanding, landByTeleport } from '@plugins/items/teleports/crossing';
import { logger } from '@runejs/common';
import * as data from '../../../data/config/random-events.json';
import { isBuilt, scattered } from './beekeeper.plugin';
import { PICTURES, seenAt } from './capt-arnav.plugin';
import { guardianFor } from './core/guardians';
import { giftFor } from './core/rewards';
import { LANDINGS } from './core/thrown';
import { AXE_TOOLS, PICKAXE_TOOLS } from './core/tools';
import { POTIONS } from './dr-jekyll.plugin';
import { clawReaches, lineUp } from './evil-twin.plugin';
import { contentsOf, muddle } from './gravedigger.plugin';
import { levers } from './lost-and-found.plugin';
import { CORNERS, amountOf, letsThrough } from './maze.plugin';
import { CONTENTS } from './mystery-box.plugin';
import { threeKeys } from './pillory.plugin';
import { presentFor } from './prison-pete.plugin';
import { question } from './quiz-master.plugin';
import { SNACKS } from './sandwich-lady.plugin';
import { cube } from './strange-box.plugin';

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

describe("Capt' Arnav's chest", () => {
    it('shows of each wheel the picture in the middle, and those before and after it', () => {
        const models = PICTURES.map(({ model }) => model);
        expect(seenAt(1)).toEqual([models[0], models[1], models[2]]);
        // Round it goes
        expect(seenAt(0)).toEqual([models[3], models[0], models[1]]);
        expect(seenAt(3)).toEqual([models[2], models[3], models[0]]);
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

describe('the maze', () => {
    it('gives what a recorded player had, by one number for all three things', () => {
        // OSRS recording 1764. Their levels are not known: 1,939 with three quarters left is one sum that makes all three
        expect([180, 2, 3].map(worth => amountOf(worth, 1939, 75))).toEqual([26, 2423, 1615]);
        expect(amountOf(1, 1500, 0)).toBe(0);
    });

    it('has four corners to begin in, and four doors that let through one way', () => {
        expect(new Set(CORNERS.map(({ key }) => key)).size).toBe(4);
        expect([true, false].map(fromAcross => letsThrough('rs:object/3628', fromAcross))).toEqual([true, true]);
        // The recorded player came to 3630 from its own tile, and was told it is not the way
        expect([true, false].map(fromAcross => letsThrough('rs:object/3630', fromAcross))).toEqual([true, false]);
        expect([true, false].map(fromAcross => letsThrough('rs:object/3629', fromAcross))).toEqual([false, true]);
    });

    it('has only things that are known', () => {
        const registry = readFileSync('data/config/item-registry.json', 'utf8');
        for (const { item } of [...data.maze.rewards, ...data.maze.chest]) {
            expect(registry).toContain(`"${item}":`);
        }
    });
});

describe("the strange box's question", () => {
    it('has one right answer of three', () => {
        const asked = new Set<string>();
        for (let each = 0; each < 300; each++) {
            const { shapes, numbers, question: words, answers, right } = cube();
            expect([new Set(shapes).size, new Set(numbers).size, new Set(answers).size]).toEqual([3, 3, 3]);
            const [kind] = words.split(' ');
            asked.add(`${kind}${right}`);
            if (kind === 'Which') {
                expect(words).toBe(`Which shape has the number ${numbers[right]}?`);
            } else {
                expect(answers[right]).toBe(String(numbers[right]));
            }
        }
        expect(asked.size).toBe(6);
    });
});

describe('the levers of the Lost and Found office', () => {
    it('are three alike and one that is not', () => {
        const places = new Set<number>();
        for (let each = 0; each < 200; each++) {
            const { shapes, odd } = levers();
            expect(new Set(shapes.filter((_, place) => place !== odd)).size).toBe(1);
            expect(shapes.filter(shape => shape === shapes[odd])).toHaveLength(1);
            places.add(odd);
        }
        expect(places.size).toBe(4);
    });
});

describe('a landing by teleport', () => {
    const landing = new Position(3212, 3424, 0);
    const teleporting = () => {
        const teleport = jest.fn(() => true);
        return { player: { teleport, inventory: { findAll: () => [] } } as unknown as Player, teleport };
    };

    it('is taken over once by what sends the player elsewhere first', () => {
        const { player, teleport } = teleporting();
        const detour = jest.fn(() => true);
        detourNextLanding(player, detour);
        expect(landByTeleport(player, landing)).toBe(true);
        expect(detour).toHaveBeenCalledWith(landing);
        expect(teleport).not.toHaveBeenCalled();
        landByTeleport(player, landing);
        expect(teleport).toHaveBeenCalledWith(landing);
    });

    it('is as ever when that will not have it after all', () => {
        const { player, teleport } = teleporting();
        detourNextLanding(player, () => false);
        landByTeleport(player, landing);
        expect(teleport).toHaveBeenCalledWith(landing);
    });
});

describe("Prison Pete's presents", () => {
    const { gifts: presents, outOf: rolls } = data.prisonPete;

    it('are all known, and come by their odds', () => {
        const registry = readFileSync('data/config/item-registry.json', 'utf8');
        for (const { item } of presents) {
            expect(registry).toContain(`"${item}":`);
        }
        expect(presents.reduce((sum, { weight }) => sum + weight, 0)).toBe(rolls);
        const coins = Array.from({ length: rolls }, (_, roll) => presentFor(roll)).filter(({ itemId }) => String(itemId) === 'rs:coins');
        expect(coins).toHaveLength(1194);
        expect(coins.every(({ amount }) => amount === 500)).toBe(true);
    });
});

describe("the gravedigger's muddle", () => {
    it('has every coffin in a wrong grave', () => {
        for (let each = 0; each < 200; each++) {
            const { stones, graves } = muddle();
            expect([...stones].sort()).toEqual([0, 1, 2, 3, 4]);
            expect([...graves].sort()).toEqual([0, 1, 2, 3, 4]);
            expect(graves.some((dead, grave) => dead === stones[grave])).toBe(false);
        }
    });

    it("has a skull and three of its owner's things in each coffin, and no two alike", () => {
        const things = [0, 1, 2, 3, 4].map(dead => contentsOf(dead));
        expect(things.every(held => held.length === 9 && held.filter(thing => thing === 'rs:item:7611').length === 1)).toBe(true);
        const own = things.flatMap(held => held.filter(thing => !['rs:item:7611', 'rs:item:7598'].includes(thing)));
        expect(own).toHaveLength(15);
        expect(new Set(own).size).toBe(15);
    });
});

describe('the evil twin', () => {
    it("stands among one of every shape, all in Molly's colour", () => {
        for (let look = 0; look < 20; look++) {
            const { looks, twin } = lineUp(look);
            expect(looks[twin]).toBe(look);
            expect(new Set(looks).size).toBe(5);
            expect(new Set(looks.map(each => each % 4)).size).toBe(1);
        }
    });

    it('is out of reach of the claw once she is in the cage', () => {
        expect(clawReaches(new Position(1870, 5132, 0))).toBe(true);
        expect(clawReaches(new Position(1868, 5124, 0))).toBe(true);
        expect(clawReaches(new Position(1866, 5124, 0))).toBe(false);
        expect(clawReaches(new Position(1870, 5133, 0))).toBe(false);
    });
});

describe('the pillory', () => {
    it('has three keys of different shapes, one of which fits', () => {
        const places = new Set<number>();
        for (let each = 0; each < 200; each++) {
            const { keys, fits } = threeKeys();
            expect(new Set(keys).size).toBe(3);
            expect(keys[fits]).toBeDefined();
            places.add(fits);
        }
        expect(places.size).toBe(3);
    });

    it('gives by the odds of its own table', () => {
        const { gifts: pillory, outOf: rolls } = data.pillory;
        const given = Array.from({ length: rolls }, (_, roll) => giftFor(roll, pillory));
        expect(given.filter(({ itemId }) => String(itemId) === 'rs:coins')).toHaveLength(56);
        expect(() => giftFor(rolls, pillory)).toThrow();
    });
});

describe("Dr Jekyll's potions", () => {
    it('are for thirteen herbs, all of them known, and never for a torstol', () => {
        const registry = readFileSync('data/config/item-registry.json', 'utf8');
        expect(POTIONS.size).toBe(13);
        expect(POTIONS.has('rs:torstol')).toBe(false);
        for (const key of [...POTIONS.keys(), ...POTIONS.values()]) {
            expect(registry).toContain(`"${key}":`);
        }
    });
});

describe("the beekeeper's hive", () => {
    it('lies in four pieces beside the board, no two in one place', () => {
        for (let each = 0; each < 100; each++) {
            const hive = scattered();
            expect(hive.places).toHaveLength(4);
            expect(hive.places.every(({ column }) => column !== 1)).toBe(true);
            expect(new Set(hive.places.map(({ column, row }) => `${column},${row}`)).size).toBe(4);
            expect(isBuilt(hive)).toBe(false);
        }
    });

    it('is built with the lid on top and every part below the last', () => {
        const places = [0, 1, 2, 3].map(row => ({ column: 1, row }));
        expect(isBuilt({ places, picked: undefined })).toBe(true);
        expect(isBuilt({ places: [places[1], places[0], places[2], places[3]], picked: undefined })).toBe(false);
    });
});
