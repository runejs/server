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
