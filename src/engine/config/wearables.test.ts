// First, as the families and the config read each other
import '@engine/config/config-handler';
import { readFileSync } from 'node:fs';
import { ItemRegistry } from '@engine/config/item-registry';
import { loadItemFamilies } from '@engine/world/items/item-families';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import * as notWorn from './not-worn.json';

/** Every item a player is offered to wear or wield can be, or is listed in not-worn.json with the reason. */
describe('an item that offers Wear or Wield', () => {
    const BOLT = JSON.stringify({ launch: 28, travel: 27 });
    let items: ItemDetails[];
    const reasons = Object.entries(notWorn)
        .filter(([reason]) => !reason.startsWith('___') && reason !== 'default')
        .map(([, listed]) => listed as { items: string[]; names?: string[] });
    const listedKeys = reasons.flatMap(reason => reason.items);
    const listedNames = reasons.flatMap(reason => reason.names ?? []);
    const offered = ({ inventoryOptions }: ItemDetails) => (inventoryOptions ?? []).some(option => /^(wear|wield)$/i.test(option ?? ''));
    const find = (key: string) => items.find(item => item.key === key);

    beforeAll(async () => {
        const registry = new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
        const loaded = (await loadItemConfigurations('data/config/items', registry)).items;
        loadItemFamilies('data/config/item-families.json', loaded);
        items = Object.values(loaded);
    }, 60_000);

    it('has a slot to go in, or a reason not to', () => {
        const without = items.filter(item => offered(item) && !item.equipmentData?.equipmentSlot && !listedNames.includes(item.name));
        expect(without.map(item => item.key).filter(key => !listedKeys.includes(key))).toEqual([]);
    });

    it('is listed only while it needs to be', () => {
        expect(new Set(listedKeys).size).toBe(listedKeys.length);
        expect(listedKeys.filter(key => !find(key) || find(key)?.equipmentData?.equipmentSlot)).toEqual([]);
    });

    it('flies as a bolt when it is one, by the 377 cache: crossbowbolt_launch and crossbowbolt_travel', () => {
        const bolts = items.filter(item => item.groups.includes('bolts') && item.equipmentData?.equipmentSlot === 'quiver');
        expect(bolts.length).toBeGreaterThan(50);
        expect(bolts.filter(({ metadata }) => JSON.stringify(metadata.projectile) !== BOLT).map(item => item.key)).toEqual([]);
    });

    it("is not among the listed when it is one of 2006's: dragonstone and poisoned adamant bolts, the Pharaoh's sceptre", () => {
        expect(find('rs:dragon_bolts_e')?.equipmentData.skillBonuses?.ranged_strength).toBe(117);
        expect(find('rs:addy_bolts_p_plus')?.equipmentData.requirements?.skills).toEqual({ ranged: 46 });
        for (const key of ['rs:pharoah_s_sceptre', 'rs:pharoah_s_sceptre:9050']) {
            expect(find(key)?.equipmentData).toMatchObject({ equipmentSlot: 'main_hand', equipmentType: 'two_handed' });
        }
    });
});
