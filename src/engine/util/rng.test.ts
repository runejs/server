import { SeededRandomSource, random, randomBetween, rollAlways, rollBetween, seedRandom, streamOf, unseedRandom } from './rng';

describe('rng', () => {
    afterEach(() => {
        unseedRandom();
    });

    it('rolls the same every time once told to, until seeded again', () => {
        rollAlways(0.5);
        expect([random(), random(), randomBetween(0, 4)]).toEqual([0.5, 0.5, 2]);
        seedRandom(1);
        expect(random()).not.toBe(0.5);
    });

    describe('SeededRandomSource', () => {
        describe('when two sources share a seed', () => {
            const a = new SeededRandomSource(1337);
            const b = new SeededRandomSource(1337);
            const sequenceA = Array.from({ length: 50 }, () => a.next());
            const sequenceB = Array.from({ length: 50 }, () => b.next());

            it('produces the same sequence', () => {
                expect(sequenceA).toEqual(sequenceB);
            });

            it('stays within [0, 1)', () => {
                expect(sequenceA.every(value => value >= 0 && value < 1)).toBe(true);
            });
        });

        describe('when two sources have different seeds', () => {
            const a = new SeededRandomSource(1);
            const b = new SeededRandomSource(2);
            const sequenceA = Array.from({ length: 10 }, () => a.next());
            const sequenceB = Array.from({ length: 10 }, () => b.next());

            it('produces different sequences', () => {
                expect(sequenceA).not.toEqual(sequenceB);
            });
        });
    });

    describe('random()', () => {
        describe('when seeded', () => {
            let first: number[];
            let second: number[];

            beforeAll(() => {
                seedRandom(42);
                first = Array.from({ length: 20 }, () => random());
                seedRandom(42);
                second = Array.from({ length: 20 }, () => random());
            });

            it('replays the same rolls after re-seeding', () => {
                expect(first).toEqual(second);
            });
        });

        describe('when unseeded', () => {
            it('still yields a number in [0, 1)', () => {
                const value = random();
                expect(value).toBeGreaterThanOrEqual(0);
                expect(value).toBeLessThan(1);
            });
        });
    });

    describe('randomBetween()', () => {
        describe('over many seeded rolls of [3, 5]', () => {
            let rolls: number[];

            beforeAll(() => {
                seedRandom(7);
                rolls = Array.from({ length: 500 }, () => randomBetween(3, 5));
            });

            it('never leaves the inclusive range', () => {
                expect(rolls.every(roll => roll >= 3 && roll <= 5)).toBe(true);
            });

            it('reaches both ends of the range', () => {
                expect(new Set(rolls)).toEqual(new Set([3, 4, 5]));
            });
        });

        describe('when min equals max', () => {
            it('returns that value', () => {
                expect(randomBetween(9, 9)).toBe(9);
            });
        });
    });

    describe('streamOf()', () => {
        describe('in a seeded world', () => {
            it("leaves the world's rolls where they would have been", () => {
                seedRandom(11);
                const untouched = [random(), random()];
                seedRandom(11);
                const own = streamOf('a clock');
                const first = random();
                own();
                own();
                expect([first, random()]).toEqual(untouched);
            });

            it('replays the same rolls for the same seed and name', () => {
                seedRandom(11);
                const once = streamOf('a clock');
                const rolls = [once(), once()];
                seedRandom(11);
                const again = streamOf('a clock');
                expect([again(), again()]).toEqual(rolls);
            });

            it('rolls differently under another name', () => {
                seedRandom(11);
                expect(streamOf('a clock')()).not.toBe(streamOf('another clock')());
            });

            it('follows the world when it is seeded again', () => {
                const stream = streamOf('a clock');
                seedRandom(11);
                const underEleven = stream();
                seedRandom(12);
                stream();
                seedRandom(11);
                expect(stream()).toBe(underEleven);
            });
        });

        describe('in an unseeded world', () => {
            it('rolls in [0, 1)', () => {
                unseedRandom();
                const roll = streamOf('a clock')();
                expect(roll).toBeGreaterThanOrEqual(0);
                expect(roll).toBeLessThan(1);
            });
        });
    });

    describe('rollBetween()', () => {
        it('keeps to the inclusive range', () => {
            seedRandom(7);
            const stream = streamOf('a clock');
            const rolls = Array.from({ length: 300 }, () => rollBetween(stream, 3, 5));
            expect(new Set(rolls)).toEqual(new Set([3, 4, 5]));
        });
    });
});
