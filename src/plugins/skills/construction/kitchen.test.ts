import type { ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import kitchen from './kitchen.plugin';
import { piecesOf } from './rooms';
import tea from './tea.plugin';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));
jest.mock('@engine/world/actor/dialogue', () => ({ dialogue: jest.fn(), execute: (run: unknown) => run }));

const slots = (...keys: string[]) => {
    const items: ({ itemId: number; amount: number } | null)[] = keys.map(key => ({ itemId: gameId(key), amount: 1 }));
    return { items, set: (slot: number, item: (typeof items)[number]) => void (items[slot] = item) };
};

describe('tea', () => {
    const hooks = tea.hooks as ItemOnItemActionHook[];
    let xp: number;
    const use = (level: number, inventory: ReturnType<typeof slots>, one: number, other: number): void => {
        const [used, usedWith] = [one, other].map(slot => inventory.items[slot]!);
        const matches = hooks.filter(({ items }) =>
            items.some(({ item1, item2 }) => {
                const pair = [gameId(item1 as string), gameId(item2 as string)];
                return pair.includes(used.itemId) && pair.includes(usedWith.itemId) && used.itemId !== usedWith.itemId;
            }),
        );
        expect(matches).toHaveLength(1);
        const skills = { hasLevel: (_: string, wanted: number) => level >= wanted, addExp: (_: string, amount: number) => (xp += amount) };
        matches[0].handler!({
            player: { inventory, skills },
            usedItem: used,
            usedWithItem: usedWith,
            usedSlot: one,
            usedWithSlot: other,
        } as never);
    };
    const left = ({ items }: ReturnType<typeof slots>): (number | null)[] => items.map(item => item?.itemId ?? null);

    beforeEach(() => {
        xp = 0;
    });

    it('is made in a pot, poured four times, and milked, and every vessel comes back', () => {
        const pack = slots('rs:tea_leaves', 'rs:teapot:7714', 'rs:hot_kettle', 'rs:porcelain_cup:7732', 'rs:bucket_of_milk');
        use(20, pack, 0, 1);
        expect(left(pack).slice(0, 2)).toEqual([null, 7712]);
        use(20, pack, 2, 1);
        expect(left(pack).slice(1, 3)).toEqual([7704, 7688]);
        expect(xp).toBe(52);
        use(20, pack, 1, 3);
        expect(left(pack)[1]).toBe(7706);
        expect(left(pack)[3]).toBe(7733);
        use(20, pack, 4, 3);
        expect(left(pack).slice(3)).toEqual([7734, gameId('rs:bucket')]);
        for (const pot of [7708, 7710, 7714]) {
            pack.items[3] = { itemId: 7732, amount: 1 };
            use(20, pack, 1, 3);
            expect(left(pack)[1]).toBe(pot);
        }
    });

    it('is beyond a cook below level 20, who loses nothing', () => {
        const pack = slots('rs:teapot_with_leaves', 'rs:hot_kettle');
        use(19, pack, 0, 1);
        expect(left(pack)).toEqual([7700, 7691]);
        expect(xp).toBe(0);
    });
});

describe('the kitchen', () => {
    it('has an answer for every larder, shelf and barrel, and a kettle for every stove but the plain firepit', () => {
        const store = new Filestore('cache', { xteas: {} });
        const hooked = (option: string) =>
            (kitchen.hooks as { objectIds: number[]; options?: string }[]).filter(({ options }) => options === option);
        const pieces = ['larder', 'shelves'].flatMap(spot => piecesOf('kitchen', spot).flatMap(({ objects }) => objects));
        expect(hooked('search').flatMap(({ objectIds }) => objectIds)).toEqual(pieces);
        const withKettle = hooked('take-kettle').flatMap(({ objectIds }) => objectIds);
        expect(withKettle).toHaveLength(piecesOf('kitchen', 'stove').length - 1);
        for (const id of withKettle) {
            expect(store.configStore.objectStore.getObject(id)!.options?.[0]).toBe('Take-kettle');
        }
    });
});
