import { PlayerQuest } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { GRID, bears, drawsGrid } from './grid';
import { UNDERGROUND_PASS_JOURNAL } from './journal';
import { ELEMENTS, OFFERINGS, ORBS, QUEST_ID, Stage, dollIsWhole, hasBurntAll, hasOfferedAll, undergroundPassVarps } from './stages';
import { WHISPERING } from './voices';

const at = (progress: number | 'complete', metadata: Record<string, unknown> = {}) => {
    const quest = new PlayerQuest(QUEST_ID);
    Object.assign(quest, { progress, complete: progress === 'complete' });
    Object.assign(quest.metadata, metadata);
    const player = {
        quests: [quest],
        getQuest: () => quest,
        inventory: { has: () => false },
        hasItemOnPerson: () => false,
    } as unknown as Player;
    return { player, quest };
};

describe('the grid', () => {
    /** Whether one may walk from the east side to the west, a tile at a time, on what bears. */
    const isCrossed = (grid: number[]): boolean => {
        const start = Array.from({ length: GRID.h }, (_, dy) => ({ x: GRID.x + GRID.w - 1, y: GRID.y + dy })).filter(tile =>
            bears(grid, tile),
        );
        const seen = new Set(start.map(({ x, y }) => `${x},${y}`));
        const queue = [...start];
        for (const { x, y } of queue) {
            for (const [dx, dy] of [
                [-1, 0],
                [1, 0],
                [0, 1],
                [0, -1],
            ]) {
                const next = { x: x + dx, y: y + dy };
                const isInside = next.x >= GRID.x && next.x < GRID.x + GRID.w && next.y >= GRID.y && next.y < GRID.y + GRID.h;
                if (isInside && !seen.has(`${next.x},${next.y}`) && bears(grid, next)) {
                    seen.add(`${next.x},${next.y}`);
                    queue.push(next);
                }
            }
        }
        return queue.some(({ x }) => x === GRID.x);
    };

    it('can be crossed by every way that is drawn, and no column differs from the last by more than a pair', () => {
        const drawn = new Set<string>();
        for (let player = 0; player < 2000; player++) {
            const { player: them, quest } = at(Stage.asked);
            drawsGrid(them);
            const grid = quest.metadata.grid as number[];
            drawn.add(grid.join());
            expect(grid.every((pair, n) => pair >= 1 && pair <= 5 && (n === 0 || Math.abs(pair - grid[n - 1]) <= 1))).toBe(true);
        }
        // By the second column: the ends have two neighbours, the rest three, on either side: 4 + 9 + 9 + 9 + 4
        expect(drawn.size).toBe(35);
        expect([...drawn].filter(grid => !isCrossed(grid.split(',').map(Number)))).toEqual([]);
    });

    it('drops whoever leaves it', () => {
        expect([bears([1, 1, 1], { x: 2475, y: 9673 }), bears([1, 1, 1], { x: 2475, y: 9675 })]).toEqual([true, false]);
    });
});

describe('what is kept of the quest', () => {
    it('is ten to one of the varp, which knows nothing of the King’s word', () => {
        const sent = (progress: number | 'complete') => undergroundPassVarps(at(progress).quest, at(progress).player)[0].value;
        expect([0, Stage.asked, Stage.metKoftik, Stage.facedIban, Stage.ibanIsDead, 'complete' as const].map(sent)).toEqual([
            0, 0, 1, 8, 9, 10,
        ]);
    });

    it('is whole only with all four of anything', () => {
        for (const [key, all, isWhole] of [
            ['burnt', ORBS, hasBurntAll],
            ['offered', OFFERINGS, hasOfferedAll],
            ['onDoll', ELEMENTS, dollIsWhole],
        ] as const) {
            expect(isWhole(at(Stage.hasDoll, { [key]: [...all] }).player)).toBe(true);
            expect(all.map((_, left) => isWhole(at(Stage.hasDoll, { [key]: all.filter((__, n) => n !== left) }).player))).toEqual(
                all.map(() => false),
            );
        }
    });

    it('has a page of the journal at every stage', () => {
        for (const stage of Object.values(Stage)) {
            const page = UNDERGROUND_PASS_JOURNAL[stage];
            const text = typeof page === 'function' ? page(at(stage).player) : page;
            expect(text).toMatch(/\w/);
        }
    });
});

it('Iban whispers in thirty-five corners, none of them twice', () => {
    expect(new Set(WHISPERING.map(({ x, y, level }) => `${x},${y},${level}`)).size).toBe(WHISPERING.length);
    expect(WHISPERING.length).toBe(35);
});
