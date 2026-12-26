import { gameId } from '@engine/config/item-keys';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import { rooms } from './rooms';
import { MENDINGS, costAtStand, mended } from './workshop.plugin';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));

describe('old things mended in a workshop', () => {
    const counted = (rusty: string): Record<string, number> => {
        const counts: Record<string, number> = {};
        for (let roll = 1; roll <= 100; roll++) {
            const found = mended(MENDINGS[rusty], roll);
            counts[found] = (counts[found] ?? 0) + 1;
        }
        return counts;
    };

    it.each(Object.entries(MENDINGS))('%s turns out to be something the game has, in a hundred of a hundred', (key, { finds }) => {
        expect(finds.reduce((sum, [weight]) => sum + weight, 0)).toBe(100);
        for (const id of [key, ...finds.map(([, item]) => item)].map(gameId)) {
            expect(id).toBeGreaterThan(0);
        }
        expect(Object.keys(counted(key))).toHaveLength(finds.length);
    });

    it('is as often each thing as its weight says', () => {
        expect(counted('rs:rusty_sword')).toMatchObject({ 'rs:iron_longsword': 37, 'rs:mithril_longsword': 4 });
        expect(counted('rs:broken_arrow')).toMatchObject({ 'rs:iron_arrow': 57, 'rs:headless_arrow': 5 });
    });

    it('holds more often the better the hand', () => {
        for (const { low, high } of Object.values(MENDINGS)) {
            expect(statRandomOdds(99, low, high)).toBeGreaterThan(statRandomOdds(1, low, high));
        }
    });

    it('costs nearly the whole price at a stand at level 1, and about half of it at 99', () => {
        expect([1, 50, 99].map(level => costAtStand(60_000, level))).toEqual([59_700, 45_000, 30_300]);
    });
});

describe("the workbench's packs", () => {
    it('each go up on one kind of hotspot', () => {
        const kinds = new Map<string, Set<unknown>>();
        for (const { spots } of rooms.values()) {
            for (const { pieces } of spots) {
                for (const { flatpack, key } of pieces) {
                    if (flatpack) {
                        kinds.set(flatpack, (kinds.get(flatpack) ?? new Set()).add(key));
                    }
                }
            }
        }
        expect(kinds.size).toBeGreaterThan(40);
        expect([...kinds].filter(([, pieces]) => pieces.size !== 1)).toEqual([]);
    });
});
