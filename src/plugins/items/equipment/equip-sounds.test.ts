// First, as the families and the config read each other
import '@engine/config/config-handler';
import { readFileSync } from 'node:fs';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { loadItemFamilies } from '@engine/world/items/item-families';
import * as data from '../../../../data/config/equip-sounds.json';
import { equipSound } from './equip-sounds';

const soundNames: Record<string, number> = JSON.parse(readFileSync('data/config/registry/sound-names.json', 'utf8')).names;

describe('the sound of wearing an item', () => {
    let items: ItemDetails[];
    const soundOf = (key: string) => equipSound(items.find(item => item.key === key)!);

    beforeAll(async () => {
        const registry = new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
        const loaded = (await loadItemConfigurations('data/config/items', registry)).items;
        // The worn stages of a Barrows piece take their slot from the whole one as the server loads
        loadItemFamilies('data/config/item-families.json', loaded);
        items = Object.values(loaded);
    }, 60_000);

    it('is there for every item that can be worn, and only for those', () => {
        const worn = items.filter(item => item.equipmentData?.equipmentSlot);
        expect(worn.length).toBeGreaterThan(1000);
        expect(worn.filter(item => !equipSound(item)).map(item => item.key)).toEqual([]);
        expect(soundOf('rs:coins')).toBeUndefined();
    });

    it("is one of the 435's own sounds", () => {
        const used = [...Object.keys(data.recorded), ...data.kinds.map(kind => kind.sound)];
        expect(used.filter(sound => soundNames[sound.replace('rs:sound/', '')] === undefined)).toEqual([]);
    });

    it('is the recorded one, for each item recorded, and each item is there once', () => {
        const recorded = Object.entries(data.recorded).flatMap(([sound, keys]) => keys.map(key => ({ key, sound })));
        expect(new Set(recorded.map(({ key }) => key)).size).toBe(recorded.length);
        expect(recorded.filter(({ key, sound }) => soundOf(key) !== sound)).toEqual([]);
    });

    it('follows its kind where the item itself was not recorded', () => {
        expect(soundOf('rs:iron_platebody')).toBe('rs:sound/equip_metal_body');
        expect(soundOf('rs:rune_longsword')).toBe('rs:sound/equip_sword');
        expect(soundOf('rs:magic_longbow')).toBe('rs:sound/equip_ranged');
        expect(soundOf('rs:iron_sq_shield')).toBe('rs:sound/equip_shield');
        expect(soundOf('rs:torags_hammer_50')).toBe(soundOf('rs:torags_hammers'));
        expect(soundOf('rs:ring_of_wealth')).toBe('rs:sound/equip_fun');
    });
});
