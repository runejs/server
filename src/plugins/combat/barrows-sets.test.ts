// A worn item's family is its id's entry here
const FAMILY_OF: Record<number, string> = {
    1: 'rs:karils_coif',
    2: 'rs:karils_leathertop',
    3: 'rs:karils_leatherskirt',
    4: 'rs:karils_crossbow',
    11: 'rs:ahrims_hood',
    12: 'rs:ahrims_robetop',
    13: 'rs:ahrims_robeskirt',
    14: 'rs:ahrims_staff',
};
jest.mock('@engine/config/config-handler', () => ({
    itemFamilies: { isBroken: () => false, familyOf: (id: number) => (FAMILY_OF[id] ? { key: FAMILY_OF[id] } : undefined) },
}));
let rolled = 0;
jest.mock('@engine/util/rng', () => ({ random: () => rolled, randomBetween: (_min: number, max: number) => max }));
const drained: [string, number][] = [];
jest.mock('./core/effects', () => ({
    baseLevelOf: () => 99,
    drainCurrentStat: (_actor: unknown, skill: string, constant: number, percent: number) => drained.push([skill, constant || percent]),
}));
const healedTo: number[] = [];
jest.mock('./core/combat-state', () => ({
    hitpointsOf: () => 50,
    maxHitpointsOf: () => 100,
    setHitpoints: (_actor: unknown, hitpoints: number) => healedTo.push(hitpoints),
}));
let praying = false;
jest.mock('./prayer/prayers', () => ({ protectsFrom: () => praying }));
jest.mock('./core/rolls', () => ({ npcMeleeRoll: () => ({ maxHit: 24 }) }));

import type { CombatHit } from '@engine/action/pipe/combat-hit.action';
import type { CombatModifierAction } from '@engine/action/pipe/combat-modifier.action';
import type { Actor } from '@engine/world/actor/actor';
import { barrowsHitEffects, brothersWeaken, dharokMultiplier } from './barrows-sets.plugin';

const wearer = (ids: number[]) =>
    ({ type: 'player', equipment: { items: ids.map(itemId => ({ itemId })) }, playGraphics: jest.fn() }) as unknown as Actor;
const target = () =>
    ({ type: 'player', equipment: { items: [] }, playGraphics: jest.fn(), playSound: jest.fn() }) as unknown as Actor & {
        playGraphics: jest.Mock;
        playSound: jest.Mock;
    };
const hit = (combatType: CombatHit['combatType'], damage: number): CombatHit => ({ damage, kind: damage > 0 ? 'hit' : 'miss', combatType });

describe("Dharok's set", () => {
    it('adds nothing at full hitpoints', () => {
        expect(dharokMultiplier(99, 99)).toBe(1);
    });

    it('raises the maximum by the share lost times the share of a hundred the level is', () => {
        // 79 of 99 lost: 1 + 0.79 x 0.99
        expect(dharokMultiplier(99, 20)).toBeCloseTo(1.7821, 4);
        // Near death at 99: nearly doubled
        expect(dharokMultiplier(99, 1)).toBeCloseTo(1.9702, 4);
        // A lower level gains less for the same share
        expect(dharokMultiplier(50, 10)).toBeCloseTo(1.2, 4);
    });

    it('takes a boost above the level as nothing lost', () => {
        expect(dharokMultiplier(99, 110)).toBe(1);
    });
});

describe('the procs on a hit', () => {
    beforeEach(() => {
        drained.length = 0;
        healedTo.length = 0;
        rolled = 0;
        praying = false;
    });

    it("Karil's: a ranged hit lowers a player's agility by a fifth, with 401 on them", async () => {
        const struck = target();
        await barrowsHitEffects({ hit: hit('ranged', 5), source: wearer([1, 2, 3, 4]), target: struck });
        expect(drained).toEqual([['agility', 20]]);
        expect(struck.playGraphics).toHaveBeenCalledWith({ id: 401, height: 92 });
    });

    it("Ahrim's: a magic hit lowers the target's strength by a tenth, with 400", async () => {
        const struck = target();
        await barrowsHitEffects({ hit: hit('magic', 5), source: wearer([11, 12, 13, 14]), target: struck });
        expect(drained).toEqual([['strength', 10]]);
        expect(struck.playGraphics).toHaveBeenCalledWith({ id: 400, height: 92 });
    });

    it('nothing without the whole set, on a miss, or on the three quarters that do not proc', async () => {
        await barrowsHitEffects({ hit: hit('ranged', 5), source: wearer([1, 2, 3]), target: target() });
        await barrowsHitEffects({ hit: hit('ranged', 0), source: wearer([1, 2, 3, 4]), target: target() });
        rolled = 0.25;
        await barrowsHitEffects({ hit: hit('ranged', 5), source: wearer([1, 2, 3, 4]), target: target() });
        expect(drained).toEqual([]);
    });

    it('Guthan himself heals through a protection prayer by what his blow would have done', async () => {
        praying = true;
        const guthan = { type: 'npc', key: 'rs:guthan_the_infested' } as unknown as Actor;
        await barrowsHitEffects({ hit: hit('melee', 0), source: guthan, target: target() });
        // 50 and his max for the blow, 24 here, rolled at its most
        expect(healedTo).toEqual([74]);
    });
});

describe('the brothers themselves, once their blow has beaten the defence', () => {
    /** What the blow shows on the player. */
    let heard: jest.Mock;
    const swing = async (key: string, combatType: 'ranged' | 'magic', spell?: string) => {
        const defender = target();
        heard = defender.playSound;
        const action = {
            attacker: { type: 'npc', key } as unknown as Actor,
            defender: defender as Actor,
            combatType,
            spell,
        } as CombatModifierAction;
        await brothersWeaken(action);
        return action.shows;
    };

    beforeEach(() => {
        drained.length = 0;
        rolled = 0;
    });

    it("Karil's shot takes a fifth of the agility, with 401 and a sound of its own", async () => {
        expect(await swing('rs:karil_the_tainted', 'ranged')).toEqual({ id: 401, delay: 0, height: 92 });
        expect(heard.mock.calls).toEqual([['rs:sound/tainted_shot']]);
        expect(drained).toEqual([['agility', 20]]);
    });

    it("Ahrim's Fire Wave takes five strength, with 400, and his curses nothing", async () => {
        expect(await swing('rs:ahrim_the_blighted', 'magic', 'rs:confuse')).toBeUndefined();
        expect(drained).toEqual([]);
        expect(await swing('rs:ahrim_the_blighted', 'magic', 'rs:fire_wave')).toEqual({ id: 400, delay: 0, height: 92 });
        expect(drained).toEqual([['strength', 5]]);
        expect(heard).not.toHaveBeenCalled();
    });

    it('nothing three times in four, nor from anyone else', async () => {
        await swing('rs:fire_wizard', 'magic', 'rs:fire_wave');
        rolled = 0.25;
        await swing('rs:ahrim_the_blighted', 'magic', 'rs:fire_wave');
        expect(drained).toEqual([]);
    });
});
