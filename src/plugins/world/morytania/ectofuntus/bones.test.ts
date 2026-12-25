import * as registry from '../../../../../data/config/item-registry.json';
import * as bones from '../../../../../data/config/items/bones.json';
import * as moreBones from '../../../../../data/config/items/imported/3000-3499.json';
import { BONEMEALS, BONEMEAL_OF, BONES, worshipXp } from './bones';

const mockItems = { ...moreBones, ...bones } as unknown as Record<string, { metadata?: { prayerBuryXp?: number } }>;
jest.mock('@engine/config/config-handler', () => ({ findItem: (key: string) => mockItems[key] ?? null }));

const known = new Set(JSON.stringify(registry).match(/rs:[a-z0-9_:]+/g));

describe('bones for the Ectofuntus', () => {
    // tip.it's calculator, 22 October 2006
    it.each([
        ['rs:bones_big', 60],
        ['rs:bones_zogre', 90],
        ['rs:bones_babydragon', 120],
        ['rs:bones_wyvern', 200],
        ['rs:bones_dragon', 288],
        ['rs:bones_fayrg', 336],
        ['rs:bones_raurg', 384],
        ['rs:bones_dagannoth', 500],
        ['rs:bones_ourg', 560],
    ])('%s are worth %d', (kind, xp) => {
        expect(worshipXp(BONEMEAL_OF[kind])).toBe(xp);
    });

    it('go in the grinder and come out as an item there is, each kind of bonemeal once but plain', () => {
        for (const key of [...BONES, ...BONEMEALS]) {
            expect([key, known.has(key)]).toEqual([key, true]);
        }
        expect(BONES).toHaveLength(BONEMEALS.length + 1);
        const meals = [...known].filter(key => /^rs:bonemeal(:\d+)?$/.test(key));
        expect([...BONEMEALS].sort()).toEqual(meals.sort());
    });

    it('all give Prayer XP', () => {
        expect(BONEMEALS.filter(meal => !(worshipXp(meal) > 0))).toEqual([]);
    });
});
