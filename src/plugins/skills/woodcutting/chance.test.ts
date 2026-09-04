import { seedRandom, unseedRandom } from '@engine/util/rng';
import { chopChance, rollChop } from './chance';
import { AXES, AXE_ITEM, TREES, type Tree, axeFor } from './woodcutting.constants';

const tree = (name: string): Tree => TREES.find(candidate => candidate.name === name)!;
const axe = (itemId: number) => axeFor(itemId)!;

describe('the odds of a log per swing', () => {
    describe('a bronze axe on a normal tree', () => {
        it("has the tree's low odds at level 1", () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.bronze), 1)).toBe(64);
        });

        it("has the tree's high odds at level 99", () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.bronze), 99)).toBe(200);
        });

        it('sits halfway at level 50', () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.bronze), 50)).toBe(132);
        });
    });

    describe('better axes', () => {
        it('scale the odds by their speed', () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.iron), 1)).toBe(96);
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.rune), 1)).toBe(224);
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.dragon), 1)).toBe(240);
        });

        it('are ordered from bronze to dragon at every level', () => {
            for (const level of [1, 30, 61, 99]) {
                const odds = [...AXES].reverse().map(candidate => chopChance(tree('Yew'), candidate, level));
                expect([...odds].sort((a, b) => a - b)).toEqual(odds);
            }
        });
    });

    describe('across trees', () => {
        it('gets harder from normal trees to magic trees', () => {
            const order = ['Tree', 'Oak', 'Willow', 'Teak', 'Maple tree', 'Yew', 'Magic tree'];
            const odds = order.map(name => chopChance(tree(name), axe(AXE_ITEM.rune), 99));
            expect([...odds].sort((a, b) => b - a)).toEqual(odds);
        });

        it('never fails on the dramen tree', () => {
            expect(chopChance(tree('Dramen tree'), axe(AXE_ITEM.bronze), 36)).toBeGreaterThanOrEqual(256);
        });
    });
});

describe('rolling swings', () => {
    const SWINGS = 4000;

    const successRate = (seed: number, treeName: string, axeId: number, level: number): number => {
        seedRandom(seed);
        try {
            let successes = 0;
            for (let i = 0; i < SWINGS; i++) {
                if (rollChop(tree(treeName), axe(axeId), level)) {
                    successes++;
                }
            }
            return successes / SWINGS;
        } finally {
            unseedRandom();
        }
    };

    it('succeeds about a quarter of the time for a level 1 with a bronze axe', () => {
        expect(successRate(1, 'Tree', AXE_ITEM.bronze, 1)).toBeCloseTo(64 / 256, 1);
    });

    it('succeeds every time once the odds pass the roll', () => {
        expect(successRate(2, 'Tree', AXE_ITEM.rune, 99)).toBe(1);
    });

    it('rarely succeeds for a level 75 with a bronze axe on a magic tree', () => {
        expect(successRate(3, 'Magic tree', AXE_ITEM.bronze, 75)).toBeLessThan(0.05);
    });

    it('is the same sequence for the same seed', () => {
        expect(successRate(4, 'Oak', AXE_ITEM.steel, 40)).toBe(successRate(4, 'Oak', AXE_ITEM.steel, 40));
    });
});
