import { Filestore } from '@runejs/filestore';
import { type ItemDetails, loadItemConfigurations } from './item-config';

/**
 * Every item a player can put on must resolve, by its game id, to a key that says how it is worn. `findItem(id)`
 * takes the last key loaded with that id, so a second key for the id (an icon, a skill guide's entry) without
 * equipment data leaves the real item unwearable, as the leather boots were.
 */
describe('items found by game id', () => {
    let items: Record<string, ItemDetails>;
    let itemIds: Record<number, string>;
    let filestore: Filestore;

    beforeAll(async () => {
        ({ items, itemIds } = await loadItemConfigurations('data/config/items/'));
        filestore = new Filestore('cache', { xteas: {} });
    });

    const unwearable = (ids: number[]): string[] =>
        ids.filter(id => !items[itemIds[id]]?.equipmentData).map(id => `${id} resolves to ${itemIds[id]}`);

    it('resolve to a key with equipment data when any key for the id has it', () => {
        const worn = new Set(
            Object.values(items)
                .filter(item => item.equipmentData && item.gameId !== undefined)
                .map(item => item.gameId),
        );
        expect(unwearable([...worn])).toEqual([]);
    });

    it('resolve to a key with equipment data when the game lets a player wear or wield them', () => {
        const wearable = Object.keys(itemIds)
            .map(Number)
            .filter(id =>
                (filestore.configStore.itemStore.getItem(id)?.widgetOptions ?? []).some(option =>
                    /^(wear|wield|equip)$/i.test(option ?? ''),
                ),
            );
        expect(unwearable(wearable)).toEqual([]);
    });
});
