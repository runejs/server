import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { type SaveItemLists, type SavedItem, readSaveItems, writeSaveItems } from '@engine/world/actor/player/saved-items';
import { type ItemFamilies, loadItemFamilies } from './item-families';

describe('item families (Barrows pieces and their stages)', () => {
    let items: Record<string, ItemDetails>;
    let families: ItemFamilies;
    const id = (key: string) => items[key].gameId;

    beforeAll(async () => {
        ({ items } = await loadItemConfigurations(
            'data/config/items',
            ItemRegistry.load('data/config/item-registry.json', { readonly: true }),
        ));
        families = loadItemFamilies('data/config/item-families.json', items);
    });

    it('round-trips every id of every family: each decodes to one stack, which shows as that id', () => {
        // Six brothers, four pieces each; a piece shows as itself, four used stages and broken
        expect(families.ids().length).toBe(6 * 4 * 6);
        for (const familyId of families.ids()) {
            const decoded = families.decode(familyId)!;
            expect([familyId, families.display(decoded.family, decoded.data)]).toEqual([familyId, familyId]);
        }
    });

    it('shows a fresh piece as itself, a used one by the quarter its points are in, and 0 as broken', () => {
        const helm = families.familyOf(id('rs:dharoks_helm'))!;
        expect(families.display(helm, undefined)).toBe(id('rs:dharoks_helm'));
        expect(families.display(helm, { durability: 1000 })).toBe(id('rs:dharoks_helm_100'));
        expect(families.display(helm, { durability: 751 })).toBe(id('rs:dharoks_helm_100'));
        expect(families.display(helm, { durability: 750 })).toBe(id('rs:dharoks_helm_75'));
        expect(families.display(helm, { durability: 1 })).toBe(id('rs:dharoks_helm_25'));
        expect(families.display(helm, { durability: 0 })).toBe(id('rs:dharoks_helm_0'));
    });

    it('wears a piece point by point, changing its id at each quarter', () => {
        let helm = { itemId: id('rs:dharoks_helm'), amount: 1 };
        helm = families.wear(helm, 1);
        expect(helm).toEqual({ itemId: id('rs:dharoks_helm_100'), amount: 1, data: { durability: 999 } });
        helm = families.wear(helm, 249);
        expect(helm.itemId).toBe(id('rs:dharoks_helm_75'));
        helm = families.wear(helm, 5000);
        expect(helm).toEqual({ itemId: id('rs:dharoks_helm_0'), amount: 1, data: { durability: 0 } });
    });

    it('breaks a used piece that is dropped, not a fresh one; repairs at the right price', () => {
        const fresh = { itemId: id('rs:dharoks_axe:0'), amount: 1 };
        expect(families.dropped(fresh)).toEqual(fresh);
        const used = families.wear(fresh, 300);
        expect(families.dropped(used).itemId).toBe(id('rs:dharoks_axe:5'));
        expect(families.repairCost(used)).toBe(300 * 100);
        expect(families.repairCost(families.wear({ itemId: id('rs:dharoks_helm'), amount: 1 }, 1000))).toBe(60000);
        expect(families.repaired(used)).toEqual(fresh);
    });

    it("gives the stages the piece's stats and slot, untradeable; broken keeps the slot without bonuses, tradeable", () => {
        const stage = items['rs:dharoks_helm_75'];
        expect(stage.equipmentData).toBe(items['rs:dharoks_helm'].equipmentData);
        expect(stage.tradable).toBe(false);
        const broken = items['rs:dharoks_helm_0'];
        expect(broken.equipmentData.equipmentSlot).toBe('head');
        expect(broken.equipmentData.defensiveBonuses).toBeUndefined();
        expect(broken.tradable).toBe(true);
        expect(broken.equippable).toBe(false);
    });

    describe('in a save', () => {
        const identity = () => ({
            idOf: (key: string) => items[key]?.gameId,
            keyOf: (gameId: number) => Object.values(items).find(item => item.gameId === gameId)?.key,
            settle: (item: { itemId: number; amount: number }) => families.settle(item),
        });
        const lists = (inventory: SavedItem[]): SaveItemLists => ({ inventory, bank: [], equipment: [], savedMetadata: {} });

        it('keeps its exact points, with the key of the stage it shows', () => {
            const helm = families.wear({ itemId: id('rs:dharoks_helm'), amount: 1 }, 420);
            const saved = writeSaveItems(lists([helm]), identity());
            expect(saved.inventory[0]).toEqual({
                itemId: id('rs:dharoks_helm_75'),
                amount: 1,
                key: 'rs:dharoks_helm_75',
                data: { durability: 580 },
            });
            expect(readSaveItems(saved, identity()).inventory).toEqual([helm]);
        });

        it('from before item data, reads a stage id as the points at the top of that stage', () => {
            const read = readSaveItems(lists([{ itemId: id('rs:dharoks_helm_75'), amount: 1 }]), identity());
            expect(read.inventory).toEqual([{ itemId: id('rs:dharoks_helm_75'), amount: 1, data: { durability: 750 } }]);
            expect(read.unmapped).toEqual([]);
        });

        it('shows the stage its points say, whatever id was written beside them', () => {
            const read = readSaveItems(
                lists([{ itemId: id('rs:dharoks_helm_100'), amount: 1, key: 'rs:dharoks_helm_100', data: { durability: 200 } }]),
                identity(),
            );
            expect(read.inventory[0]?.itemId).toBe(id('rs:dharoks_helm_25'));
        });
    });
});
