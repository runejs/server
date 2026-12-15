import { type ItemIdentity, type SaveItemLists, UNMAPPED, readSaveItems, writeSaveItems } from './saved-items';

const identityOf = (ids: Record<string, number>): ItemIdentity => {
    const keys = new Map(Object.entries(ids).map(([key, id]) => [id, key]));
    return { idOf: key => ids[key], keyOf: id => keys.get(id) };
};

const registry = identityOf({ 'rs:coins': 995, 'rs:abyssal_whip': 4151, 'rs:bronze_dagger': 1205, 'rs:shears': 1735 });

const save = (lists: Partial<SaveItemLists>): SaveItemLists => ({ inventory: [], bank: [], equipment: [], savedMetadata: {}, ...lists });

describe('saved items', () => {
    it('loads a save from before keys exactly as before', () => {
        const legacy = save({
            inventory: [{ itemId: 995, amount: 50 }, null, { itemId: 4151, amount: 1 }],
            bank: [{ itemId: 1205, amount: 3 }],
        });
        const read = readSaveItems(legacy, registry);
        expect(read.inventory).toEqual([{ itemId: 995, amount: 50 }, null, { itemId: 4151, amount: 1 }]);
        expect(read.bank).toEqual([{ itemId: 1205, amount: 3 }]);
        expect(read.unmapped).toEqual([]);
        expect(read.savedMetadata[UNMAPPED]).toBeUndefined();
    });

    it('writes every item with its key beside its id, held items included', () => {
        const written = writeSaveItems(
            save({
                inventory: [{ itemId: 995, amount: 50 }, null],
                savedMetadata: { heldItems: { 'rs:arena_keeper': [{ itemId: 1735, amount: 1 }] } },
            }),
            registry,
        );
        expect(written.inventory).toEqual([{ itemId: 995, amount: 50, key: 'rs:coins' }, null]);
        expect(written.savedMetadata.heldItems).toEqual({ 'rs:arena_keeper': [{ itemId: 1735, amount: 1, key: 'rs:shears' }] });
    });

    it('trusts the key over the id when they disagree', () => {
        const read = readSaveItems(save({ equipment: [{ itemId: 1, amount: 1, key: 'rs:abyssal_whip' }] }), registry);
        expect(read.equipment).toEqual([{ itemId: 4151, amount: 1 }]);
    });

    it('keeps what it cannot place in unmappedItems, with where it was, and drops nothing', () => {
        const read = readSaveItems(
            save({
                inventory: [
                    { itemId: 30000, amount: 1, key: 'dq:gone/grail' },
                    { itemId: 4151, amount: 1 },
                ],
                bank: [{ itemId: 64000, amount: 2 }],
                savedMetadata: { heldItems: { 'rs:arena_keeper': [{ itemId: 64001, amount: 1 }] } },
            }),
            registry,
        );
        expect(read.inventory).toEqual([null, { itemId: 4151, amount: 1 }]);
        expect(read.bank).toEqual([null]);
        expect(read.savedMetadata.heldItems).toEqual({ 'rs:arena_keeper': [] });
        expect(read.savedMetadata[UNMAPPED].map((u: any) => [u.from, u.slot, u.saved.itemId])).toEqual([
            ['inventory', 0, 30000],
            ['bank', 0, 64000],
            ['held:rs:arena_keeper', 0, 64001],
        ]);
        // A later login adds to the list rather than replacing it.
        const again = readSaveItems(save({ bank: [{ itemId: 64002, amount: 1 }], savedMetadata: read.savedMetadata }), registry);
        expect(again.savedMetadata[UNMAPPED]).toHaveLength(4);
    });

    it('survives every id changing: written under one assignment, read under a shuffled one, every key comes back', () => {
        const keys = ['rs:coins', 'rs:abyssal_whip', 'rs:bronze_dagger', 'rs:shears'];
        const before = identityOf({ 'rs:coins': 995, 'rs:abyssal_whip': 4151, 'rs:bronze_dagger': 1205, 'rs:shears': 1735 });
        const shuffled = identityOf(Object.fromEntries(keys.map((key, i) => [key, 20000 + ((i * 7) % keys.length)])));
        const items = keys.map((key, i) => ({ itemId: before.idOf(key)!, amount: i + 1 }));
        const read = readSaveItems(writeSaveItems(save({ inventory: items, bank: [...items].reverse() }), before), shuffled);
        expect(read.unmapped).toEqual([]);
        expect(read.inventory.map(item => [shuffled.keyOf(item!.itemId), item!.amount])).toEqual(keys.map((key, i) => [key, i + 1]));
        expect(read.bank.map(item => shuffled.keyOf(item!.itemId))).toEqual([...keys].reverse());
    });
});
