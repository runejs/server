import { seedRandom, unseedRandom } from '@engine/util/rng';
import { chopChance, rollChop } from './chance';
import { AXES, AXE_ITEM, TREES, type Tree, axeFor } from './woodcutting.constants';

const tree = (name: string): Tree => TREES.find(candidate => candidate.name === name)!;
const axe = (itemId: number) => axeFor(itemId)!;

describe('the odds of a log per swing', () => {
    // The game's stat_random adds one to the pair's line
    describe('a bronze axe on a normal tree', () => {
        it("has the tree's low odds at level 1", () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.bronze), 1)).toBe(64 + 1);
        });

        it("has the tree's high odds at level 99", () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.bronze), 99)).toBe(200 + 1);
        });

        it('sits halfway at level 50', () => {
            expect(chopChance(tree('Tree'), axe(AXE_ITEM.bronze), 50)).toBe(132 + 1);
        });
    });

    /** Bronze to dragon: the OSRS wiki's success charts of each tree, which Lost City 377's trees.dbrow has too but for the dragon axe. */
    describe("every axe's own pair (review woodcutting WC-F5, WC-F6)", () => {
        const METALS = ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune', 'dragon'] as const;
        it.each([
            ['Tree', '64,200 96,300 128,400 144,450 160,500 192,600 224,700 240,750'],
            ['Dead tree', '64,200 96,300 128,400 144,450 160,500 192,600 224,700 240,750'],
            ['Achey Tree', '64,200 96,300 128,400 144,450 160,500 192,600 224,700 240,750'],
            ['Oak', '32,100 48,150 64,200 72,225 80,250 96,300 112,350 120,375'],
            ['Willow', '16,50 24,75 32,100 36,112 40,125 48,150 56,175 60,187'],
            ['Teak', '15,46 23,70 31,93 35,102 39,117 47,140 55,164 60,190'],
            ['Maple tree', '8,25 12,37 16,50 18,56 20,62 24,75 28,87 30,93'],
            ['Hollow tree', '18,26 28,40 36,54 42,57 46,68 59,81 64,94 67,101'],
            ['Mahogany', '8,25 12,38 16,50 18,54 20,63 25,75 29,88 34,94'],
            ['Yew', '4,12 6,19 8,25 9,28 10,31 12,37 14,44 15,47'],
            ['Magic tree', '2,6 3,9 4,12 5,13 5,15 6,18 7,21 7,22'],
        ])('%s: %s', (name, pairs) => {
            expect(METALS.map(metal => `${tree(name).chance[metal].low},${tree(name).chance[metal].high}`).join(' ')).toBe(pairs);
        });
    });

    describe('better axes', () => {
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
