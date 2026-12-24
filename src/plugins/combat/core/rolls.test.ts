import type { Actor } from '@engine/world/actor/actor';
import { resolveSwing } from './rolls';

/** Each roll's bounds, and it rolls the lowest, or the highest while a test says so. */
const rolled: [number, number][] = [];
let mockHighest = false;
jest.mock('@engine/util/rng', () => ({
    randomBetween: (min: number, max: number) => {
        rolled.push([min, max]);
        return mockHighest ? max : min;
    },
}));
jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({}) }));

/** An NPC with nothing to change the roll: no hooks, no bonuses. */
const npc = {
    type: 'npc',
    actionPipeline: { call: async () => undefined },
    skills: { defence: { level: 1 }, magic: { level: 1 } },
} as unknown as Actor;

describe('a successful swing', () => {
    beforeEach(() => {
        rolled.length = 0;
    });

    it("rolls its damage evenly from its min hit to its max (Graardor's smash, 15 to 35)", async () => {
        const hit = await resolveSwing(npc, npc, { attackRoll: 100, maxHit: 35, minHit: 15, attackType: 'ranged' }, 'ranged', 2, {
            guaranteed: true,
        });
        expect(rolled).toEqual([[15, 35]]);
        expect(hit.damage).toBe(15);
        expect(hit.delay).toBe(2);
    });

    it('rolls from nothing without a min hit', async () => {
        await resolveSwing(npc, npc, { attackRoll: 100, maxHit: 35, attackType: 'ranged' }, 'ranged', 2, { guaranteed: true });
        expect(rolled).toEqual([[0, 35]]);
    });

    it('never rolls a min above its max', async () => {
        await resolveSwing(npc, npc, { attackRoll: 100, maxHit: 10, minHit: 15, attackType: 'ranged' }, 'ranged', 2, { guaranteed: true });
        expect(rolled).toEqual([[10, 10]]);
    });
});

describe('a swing a hook sends through defence', () => {
    beforeEach(() => {
        rolled.length = 0;
    });

    it('lands without the two sides being rolled, and the later stages are told', async () => {
        const stages: [string, boolean | undefined][] = [];
        // Verac's, at the accuracy stage; the later stages only look
        const verac = {
            ...npc,
            actionPipeline: {
                call: async (_name: string, action: { stage: string; throughDefence?: boolean; stopped?: boolean }) => {
                    if (action.stage === 'accuracy') {
                        action.throughDefence = true;
                        // A protection prayer, which must not matter
                        action.stopped = true;
                    }
                    stages.push([action.stage, action.throughDefence]);
                },
            },
        } as unknown as Actor;
        const hit = await resolveSwing(verac, npc, { attackRoll: 100, maxHit: 20, attackType: 'crush' }, 'melee');
        expect(hit.accurate).toBe(true);
        // Only the damage was rolled
        expect(rolled).toEqual([[0, 20]]);
        expect(stages).toEqual([
            ['accuracy', true],
            ['defence', true],
            ['maxHit', true],
            ['beatsDefence', true],
            ['damage', true],
        ]);
    });
});

describe('a swing a prayer stops', () => {
    const stages: string[] = [];
    const attacker = {
        ...npc,
        actionPipeline: {
            call: async (_name: string, action: { stage: string; stopped?: boolean }) => {
                stages.push(action.stage);
                action.stopped = action.stage === 'accuracy' || undefined;
            },
        },
    } as unknown as Actor;

    beforeEach(() => {
        rolled.length = 0;
        stages.length = 0;
        mockHighest = true;
    });

    afterEach(() => {
        mockHighest = false;
    });

    it('does nothing, though its roll beats the defence and content is told so', async () => {
        const hit = await resolveSwing(attacker, npc, { attackRoll: 1_000_000, maxHit: 20, attackType: 'ranged' }, 'ranged');
        expect([hit.accurate, hit.damage]).toEqual([false, 0]);
        expect(stages).toEqual(['accuracy', 'defence', 'maxHit', 'beatsDefence']);
    });

    it('is told of nothing when its roll does not', async () => {
        const hit = await resolveSwing(attacker, npc, { attackRoll: 0, maxHit: 20, attackType: 'ranged' }, 'ranged');
        expect(hit.accurate).toBe(false);
        expect(stages).toEqual(['accuracy', 'defence', 'maxHit']);
    });
});

describe('a hook that adds to a stage', () => {
    beforeEach(() => {
        rolled.length = 0;
    });

    /** An attacker whose hooks push these at the max hit stage. */
    const withMaxHit = (multipliers: number[], bonuses: number[]): Actor =>
        ({
            ...npc,
            actionPipeline: {
                call: async (_name: string, action: { stage: string; multipliers: number[]; bonuses: number[] }) => {
                    if (action.stage === 'maxHit') {
                        action.multipliers.push(...multipliers);
                        action.bonuses.push(...bonuses);
                    }
                },
            },
        }) as unknown as Actor;

    it('adds its bonus to the max hit (garlic against Count Draynor, +1)', async () => {
        await resolveSwing(withMaxHit([], [1]), npc, { attackRoll: 100, maxHit: 10, attackType: 'crush' }, 'melee', 0, {
            guaranteed: true,
        });
        expect(rolled).toEqual([[0, 11]]);
    });

    it('adds it after the multipliers, which it is not scaled by', async () => {
        // floor(15 × 1.15) = 17, then +1
        await resolveSwing(withMaxHit([1.15], [1]), npc, { attackRoll: 100, maxHit: 15, attackType: 'crush' }, 'melee', 0, {
            guaranteed: true,
        });
        expect(rolled).toEqual([[0, 18]]);
    });

    it('never takes a stage below nothing', async () => {
        await resolveSwing(withMaxHit([], [-5]), npc, { attackRoll: 100, maxHit: 3, attackType: 'crush' }, 'melee', 0, {
            guaranteed: true,
        });
        expect(rolled).toEqual([[0, 0]]);
    });
});
