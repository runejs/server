import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { canonIdentity, migrateSave } from './save-migrate';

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

describe("save migration's items beyond the files", () => {
    it('knows quest items and items added live by their ledgers, and a renamed one by its old key', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-canon-'));
        try {
            writeFileSync(join(dir, 'ids.json'), JSON.stringify({ next: { item: 30001 }, items: { 'dq:grail/cup': 30000 } }));
            writeFileSync(
                join(dir, 'item-additions.json'),
                JSON.stringify({
                    next: 20002,
                    ids: { 'promises:hennings_whip': 20000, 'promises:hennings_whip:noted': 20001 },
                    items: {},
                    aliases: { 'rs:hennings_whip': 'promises:hennings_whip' },
                }),
            );
            const files = {
                idOf: (key: string) => (key === 'rs:bucket' ? 1925 : undefined),
                keyOf: (id: number) => (id === 1925 ? 'rs:bucket' : undefined),
            };
            const identity = canonIdentity(files, dir);
            expect(['rs:bucket', 'dq:grail/cup', 'promises:hennings_whip', 'rs:hennings_whip'].map(identity.idOf)).toEqual([
                1925, 30000, 20000, 20000,
            ]);
            expect(identity.keyOf(20000)).toBe('promises:hennings_whip');
            const { unmapped, changed } = migrateSave(
                { inventory: [{ itemId: 20000, amount: 1, key: 'rs:hennings_whip' }], bank: [], equipment: [] },
                identity,
            );
            expect(unmapped).toEqual([]);
            expect(changed).toEqual([]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
