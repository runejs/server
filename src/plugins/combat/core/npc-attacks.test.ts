import type { NpcAttackConfig } from '@engine/config/npc-config';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { chooseAttack, farthestReach, setNpcAttackRule, usableAttacks } from './npc-attacks';

let roll = 0;
const rolls: number[] = [];
jest.mock('@engine/util/rng', () => ({
    random: () => {
        rolls.push(roll);
        return roll;
    },
}));
// Within reach when the attack reaches at least as far as the target stands
let distance = 1;
jest.mock('./reach', () => ({ withinMeleeReach: (_npc: unknown, _target: unknown, range: number) => range >= distance }));
jest.mock('./npc-details', () => ({ npcDetailsOf: () => null }));
// The skills the target has lowered
const drained = new Set<string>();
jest.mock('./effects', () => ({ isDrained: (_actor: unknown, skill: string) => drained.has(skill) }));
jest.mock('./spells', () => ({
    spellByKey: (key: string) => (key === 'rs:weaken' ? { drain: { skill: 'strength', constant: 1, percent: 5 } } : undefined),
}));

const npc = {} as Npc;
const target = {} as Actor;
const bite: NpcAttackConfig = { type: 'melee', attackType: 'stab', attackRange: 1, weight: 3 };
const bolt: NpcAttackConfig = { type: 'magic', attackType: 'magic', attackRange: 8, spell: 'rs:fire_strike', weight: 1 };

describe('an NPC with more than one way to attack', () => {
    beforeEach(() => {
        rolls.length = 0;
    });

    it('reaches as far as its farthest attack', () => {
        expect(farthestReach([bite, bolt])).toBe(8);
    });

    it('casts from afar, the only way that reaches, without rolling for it', () => {
        distance = 5;
        expect(chooseAttack(npc, target, [bite, bolt])).toBe(bolt);
        expect(rolls).toEqual([]);
    });

    it('picks by weight when both reach', () => {
        distance = 1;
        roll = 0.5;
        expect(chooseAttack(npc, target, [bite, bolt])).toBe(bite);
        roll = 0.8;
        expect(chooseAttack(npc, target, [bite, bolt])).toBe(bolt);
    });

    it('has nothing when no attack reaches', () => {
        distance = 9;
        expect(chooseAttack(npc, target, [bite, bolt])).toBeNull();
    });
});

describe('an NPC whose attack lowers stats', () => {
    const swing: NpcAttackConfig = { type: 'melee', attackType: 'crush', attackRange: 1, weight: 3 };
    const rot: NpcAttackConfig = {
        type: 'magic',
        attackType: 'magic',
        attackRange: 1,
        weight: 1,
        drains: [
            { skill: 'attack', constant: 0, percent: 5 },
            { skill: 'defence', constant: 0, percent: 5 },
        ],
    };

    beforeEach(() => {
        rolls.length = 0;
        drained.clear();
        distance = 1;
    });

    it('may cast it while none of its stats is lowered', () => {
        roll = 0.9;
        expect(chooseAttack(npc, target, [swing, rot])).toBe(rot);
    });

    it('swings instead while any of them is lowered, without rolling for it', () => {
        drained.add('defence');
        expect(chooseAttack(npc, target, [swing, rot])).toBe(swing);
        expect(rolls).toEqual([]);
    });
});

describe('an NPC that casts a curse of the spellbook', () => {
    const kick: NpcAttackConfig = { type: 'melee', attackType: 'crush', attackRange: 1, weight: 1 };
    const weaken: NpcAttackConfig = { type: 'magic', attackType: 'magic', attackRange: 1, spell: 'rs:weaken', weight: 1 };

    beforeEach(() => {
        rolls.length = 0;
        drained.clear();
        distance = 1;
    });

    it('does not cast it on a target whose stat it lowers is lowered already', () => {
        drained.add('strength');
        expect(chooseAttack(npc, target, [kick, weaken])).toBe(kick);
        drained.clear();
        roll = 0.9;
        expect(chooseAttack(npc, target, [kick, weaken])).toBe(weaken);
    });
});

describe('an NPC that casts only from afar', () => {
    const slash: NpcAttackConfig = { type: 'melee', attackType: 'slash', attackRange: 1, weight: 1 };
    const flamestrike: NpcAttackConfig = { type: 'magic', attackType: 'magic', attackRange: 10, minRange: 2, weight: 1 };

    beforeEach(() => {
        rolls.length = 0;
        drained.clear();
    });

    it('slashes a target beside it, without rolling', () => {
        distance = 1;
        expect(chooseAttack(npc, target, [slash, flamestrike])).toBe(slash);
        expect(rolls).toEqual([]);
    });

    it('casts at one farther off', () => {
        distance = 4;
        expect(chooseAttack(npc, target, [slash, flamestrike])).toBe(flamestrike);
    });
});

describe('an attack rule', () => {
    // At a target without what protects it, only the gaze; at one with it, only the melee (the slayer gazes)
    let protectedTarget = false;
    beforeAll(() => {
        setNpcAttackRule('test_gaze', (_npc, _target, attack) => (attack.type === 'magic') === !protectedTarget);
    });

    afterAll(() => {
        setNpcAttackRule('test_gaze', () => true);
    });

    it('leaves only the attacks it allows, and the reach goes with them', () => {
        protectedTarget = false;
        expect(usableAttacks(npc, target, [bite, bolt])).toEqual([bolt]);
        expect(farthestReach(usableAttacks(npc, target, [bite, bolt]))).toBe(8);
        protectedTarget = true;
        expect(usableAttacks(npc, target, [bite, bolt])).toEqual([bite]);
        expect(farthestReach(usableAttacks(npc, target, [bite, bolt]))).toBe(1);
    });

    it('never picks an attack it rules out, even one that reaches', () => {
        protectedTarget = true;
        distance = 1;
        expect(chooseAttack(npc, target, [bite, bolt])).toBe(bite);
        protectedTarget = false;
        expect(chooseAttack(npc, target, [bite, bolt])).toBe(bolt);
    });

    it('leaves every attack when it allows none, so the NPC can still fight', () => {
        protectedTarget = false;
        expect(usableAttacks(npc, target, [bite])).toEqual([bite]);
    });
});
