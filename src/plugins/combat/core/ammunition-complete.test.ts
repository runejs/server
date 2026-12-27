import { resolve } from 'path';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { firesFrom, projectileOf } from './ammunition';
import { isThrownWeapon } from './weapons';

/**
 * Everything that is shot or thrown can be, and flies as itself: forty-one kinds could not be used at all (the arrows and javelins (p+) and (p++), the
 * fire arrows and the brutal ones), and all of those, the poisoned darts and knives and more flew as bronze arrows.
 */
describe('ammunition', () => {
    let items: ItemDetails[];
    const byName = (name: string) => items.find(item => item.name === name);
    /** The clean kind of one that is poisoned: the cache shortens some names. */
    const cleanName = (name: string) =>
        name
            .replace(/ ?\(p\+*\)$/, '')
            .replace(/^(Adam|Addy) /, 'Adamant ')
            .replace("jav'n", 'javelin');
    const isAmmunition = (item: ItemDetails) => item.equipmentData?.equipmentSlot === 'quiver' || isThrownWeapon(item);

    beforeAll(async () => {
        const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
        items = Object.values((await loadItemConfigurations(resolve('data/config/items'), registry)).items);
    });

    it('is what its clean kind is in all but the poison', () => {
        const poisoned = items.filter(({ name }) => /^(?!Poisoned).*(arrow|bolts?|dart|knife|jav\S+) ?\(p\+*\)$/.test(name));
        expect(poisoned.length).toBeGreaterThan(80);
        const whatItIs = (item?: ItemDetails) => item && { ...item.equipmentData, look: projectileOf(item) };
        for (const item of poisoned) {
            const clean = byName(cleanName(item.name)) ?? byName(cleanName(item.name).replace(/bolt$/, 'bolts'));
            expect([item.name, whatItIs(item)]).toEqual([item.name, whatItIs(clean)]);
        }
    });

    it('is fired by something, all that is worn in the quiver', () => {
        const weapons = items.filter(({ equipmentData }) => equipmentData?.weaponInfo?.ammunition);
        const idle = items.filter(
            item =>
                item.equipmentData?.equipmentSlot === 'quiver' &&
                !weapons.some(
                    weapon => firesFrom(weapon, item) && (item.groups.includes('ogre_arrows') || levelOf(item) <= levelOf(weapon)),
                ),
        );
        // Shot over water and up cliffs, by the places for it
        expect(idle.map(({ key }) => key)).toEqual(['rs:mith_grapple:9419']);
    });

    it('flies as itself', () => {
        const plain = items.filter(item => isAmmunition(item) && !item.metadata?.projectile).map(({ key }) => key);
        expect(plain).toEqual(['rs:mith_grapple:9419']);
        const looks = (key: string) => projectileOf(items.find(item => item.key === key)!);
        expect(looks('rs:rune_arrow_p_plus')).toEqual({ launch: 24, travel: 15 });
        expect(looks('rs:rune_fire_arrows_lit')).toEqual({ launch: 26, travel: 17 });
        expect(looks('rs:black_dart')).toEqual({ launch: 273, travel: 34 });
        expect(looks('rs:toktz_xil_ul')).toEqual({ travel: 442 });
    });

    it('sounds as itself when thrown, where it is no dart', () => {
        const soundOf = (key: string) => items.find(item => item.key === key)?.equipmentData?.weaponInfo?.attack_sound;
        const plain = items.filter(item => isThrownWeapon(item) && soundOf(item.key) === undefined && !item.key.includes('dart'));
        expect(plain.map(({ key }) => key)).toEqual([]);
        expect(['rs:toktz_xil_ul', 'rs:holy_water', 'rs:mud_pie'].map(soundOf)).toEqual([2706, 2708, 1649]);
    });

    it('is thrown from further than a tile', () => {
        const near = items.filter(item => isThrownWeapon(item) && (item.equipmentData?.weaponInfo?.attack_range ?? 1) < 3);
        expect(near.map(({ key }) => key)).toEqual([]);
    });
});

const levelOf = (item: ItemDetails): number => item.equipmentData?.requirements?.skills?.ranged ?? 1;
