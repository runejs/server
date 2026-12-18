import type { Actor } from '@engine/world/actor/actor';
import { resolveSwing } from './rolls';

/** Each damage roll's bounds, and it rolls the lowest. */
const rolled: [number, number][] = [];
jest.mock('@engine/util/rng', () => ({
    randomBetween: (min: number, max: number) => {
        rolled.push([min, max]);
        return min;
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
                call: async (_name: string, action: { stage: string; throughDefence?: boolean; multipliers: number[] }) => {
                    if (action.stage === 'accuracy') {
                        action.throughDefence = true;
                        // A protection prayer's nothing, which must not matter
                        action.multipliers.push(0);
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
            ['damage', true],
        ]);
    });
});
