import { migrateSave } from './save-migrate';

const ids: Record<string, number> = { 'rs:coins': 995, 'rs:abyssal_whip': 4151 };
const identity = { idOf: (key: string) => ids[key], keyOf: (id: number) => Object.keys(ids).find(key => ids[key] === id) };

describe('save migration', () => {
    it('adds keys and changes no slot of a save it can place', () => {
        const { migrated, unmapped, changed } = migrateSave(
            { inventory: [{ itemId: 995, amount: 7 }, null], bank: [], equipment: [{ itemId: 4151, amount: 1 }], savedMetadata: {} },
            identity,
        );
        expect(unmapped).toEqual([]);
        expect(changed).toEqual([]);
        expect(migrated.inventory[0]).toEqual({ itemId: 995, amount: 7, key: 'rs:coins' });
        expect(migrated.unmapped).toBeUndefined();
    });

    it('reports every slot it would change and every item it cannot place', () => {
        const { unmapped, changed } = migrateSave(
            {
                inventory: [
                    { itemId: 1, amount: 1, key: 'rs:abyssal_whip' },
                    { itemId: 64000, amount: 1 },
                ],
                bank: [],
                equipment: [],
                savedMetadata: {},
            },
            identity,
        );
        expect(changed).toEqual([
            'inventory slot 0: {"itemId":1,"amount":1,"key":"rs:abyssal_whip"} became {"itemId":4151,"amount":1,"key":"rs:abyssal_whip"}',
            'inventory slot 1: {"itemId":64000,"amount":1} became null',
        ]);
        expect(unmapped.map(item => item.saved.itemId)).toEqual([64000]);
    });
});
