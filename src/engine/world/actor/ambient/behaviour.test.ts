import { type ConditionContext, Cooldowns, type Weighted, holds, hourWithin, pick } from './behaviour';

jest.mock('@engine/util/rng', () => ({ random: () => mockRoll, randomBetween: (min: number) => min }));
let mockRoll = 0.5;

const context = (overrides: Partial<ConditionContext> = {}): ConditionContext => ({
    playersWithin: () => 0,
    partnerWithin: () => false,
    mood: 0,
    ticksSince: () => Number.POSITIVE_INFINITY,
    hour: null,
    said: () => false,
    ...overrides,
});

describe('a condition', () => {
    it('reads players nearby', () => {
        expect(holds({ playersWithin: 3 }, context({ playersWithin: () => 1 }))).toBe(true);
        expect(holds({ noPlayersWithin: 3 }, context({ playersWithin: () => 1 }))).toBe(false);
    });

    it('reads mood within a range', () => {
        expect(holds({ mood: { min: 0.2 } }, context({ mood: 0.5 }))).toBe(true);
        expect(holds({ mood: { max: -0.2 } }, context({ mood: 0.5 }))).toBe(false);
    });

    it('reads how long since a mark', () => {
        expect(holds({ notSince: 'chat', ticks: 50 }, context({ ticksSince: () => 60 }))).toBe(true);
        expect(holds({ notSince: 'chat', ticks: 50 }, context({ ticksSince: () => 10 }))).toBe(false);
        expect(holds({ since: 'caught', ticks: 50 }, context({ ticksSince: () => 10 }))).toBe(true);
        expect(holds({ since: 'caught', ticks: 50 }, context({ ticksSince: () => Number.POSITIVE_INFINITY }))).toBe(false);
    });

    it('reads the hour, wrapping midnight, and never holds without a clock', () => {
        expect(hourWithin(23, { from: 22, to: 4 })).toBe(true);
        expect(hourWithin(2, { from: 22, to: 4 })).toBe(true);
        expect(hourWithin(12, { from: 22, to: 4 })).toBe(false);
        expect(holds({ hour: { from: 0, to: 24 } }, context({ hour: null }))).toBe(false);
    });

    it('reads what was said', () => {
        const said = (tag: string) => tag === 'quiet';
        expect(holds({ said: 'quiet' }, context({ said }))).toBe(true);
        expect(holds({ notSaid: 'quiet' }, context({ said }))).toBe(false);
    });
});

describe('picking a way', () => {
    const ways: Weighted<string>[] = [
        { to: 'a', weight: 1 },
        { to: 'b', weight: 3 },
    ];

    it('chooses by weight through the seeded roll', () => {
        mockRoll = 0.1;
        expect(pick(ways, context(), new Cooldowns(), 0)?.to).toBe('a');

        mockRoll = 0.9;
        expect(pick(ways, context(), new Cooldowns(), 0)?.to).toBe('b');
    });

    it('leaves out ways whose conditions fail', () => {
        mockRoll = 0.1;
        const gated: Weighted<string>[] = [{ to: 'a', weight: 1, when: [{ playersWithin: 2 }] }, ...ways];

        expect(pick(gated, context(), new Cooldowns(), 0)?.to).toBe('a');
    });

    it('holds a way back for its cooldown', () => {
        mockRoll = 0.1;
        const cooldowns = new Cooldowns();
        const cooled: Weighted<string>[] = [
            { to: 'a', weight: 10, cooldown: 100 },
            { to: 'b', weight: 1 },
        ];

        expect(pick(cooled, context(), cooldowns, 0)?.to).toBe('a');
        expect(pick(cooled, context(), cooldowns, 50)?.to).toBe('b');
        expect(pick(cooled, context(), cooldowns, 100)?.to).toBe('a');
    });

    it('returns nothing when no way is open', () => {
        expect(pick([{ to: 'a', weight: 0 }], context(), new Cooldowns(), 0)).toBeNull();
    });
});
