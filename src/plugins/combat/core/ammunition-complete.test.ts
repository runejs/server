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

    /** Jagex's manual, article 2733 (autumn 2006): the metal a tip goes on, and the crossbow that fires "up to" it. */
    it.each([
        ['bronze', 1, ['opal']],
        ['blurite', 16, ['jade']],
        ['iron', 26, ['pearl']],
        ['steel', 31, ['topaz']],
        ['mithril', 36, ['emerald', 'sapphire']],
        ['adamant', 46, ['ruby', 'diamond']],
        ['rune', 61, ['dragon', 'onyx']],
    ])('with a gem on a bolt of %s needs level %i, as its crossbow does', (metal, level, gems) => {
        const crossbow = items.find(({ key }) => key === `rs:${metal}_crossbow` || key === `rs:${metal}_c_bow`);
        expect([metal, crossbow && levelOf(crossbow)]).toEqual([metal, level]);
        for (const gem of gems) {
            const [clean, enchanted] = [`${gem} bolts`, `${gem} bolts (e)`].map(name =>
                items.find(item => item.name.toLowerCase() === name),
            );
            expect([gem, clean && levelOf(clean), enchanted && levelOf(enchanted)]).toEqual([gem, level, level]);
            const strengthOf = (item?: ItemDetails) => item?.equipmentData?.skillBonuses?.ranged_strength;
            expect([gem, strengthOf(clean)]).toEqual([gem, strengthOf(enchanted)]);
        }
    });

    /**
     * The same article (25 August 2006), and tip.it's guide of that autumn alike. Those of today (18, 30, 42, 54, 66, 78, 90) are of 18 June 2007,
     * when "your crossbow will fire faster and hit harder" (Jagex).
     */
    it.each([
        ['crossbow', 6],
        ['phoenix_crossbow', 6],
        ['bronze_crossbow', 11],
        ['blurite_c_bow', 17],
        ['iron_crossbow', 23],
        ['steel_crossbow', 28],
        ['mithril_crossbow', 32],
        ['adamant_crossbow', 41],
        ['rune_crossbow', 50],
        ['dorgeshuun_crossbow', 42],
        ['karils_crossbow', 84],
    ])('is fired from a %s with the bonus of 2006, +%i', (name, bonus) => {
        const crossbow = items.find(({ key }) => key === `rs:${name}`);
        expect(crossbow?.equipmentData?.offensiveBonuses?.ranged).toBe(bonus);
    });

    /** Jagex's manual, article 2001 (autumn 2006): level and attack bonus. */
    it.each([
        ['javelin', [5, 8, 12, 17, 24, 38]],
        ['dart', [3, 4, 5, 8, 11, 15]],
        ['knife', [4, 5, 8, 11, 15, 25]],
        ['thrownaxe', [4, 5, 8, 12, 17, 26]],
    ])('thrown as a %s has the levels and bonuses of 2006', (kind, bonuses) => {
        const ours = ['Bronze', 'Iron', 'Steel', 'Mithril', 'Adamant', 'Rune'].map(
            // The cache's own slip: "Adamnt thrownaxe"
            metal => byName(`${metal} ${kind}`) ?? byName(`${metal.replace('ant', 'nt')} ${kind}`),
        );
        expect(ours.map(item => item && levelOf(item))).toEqual([1, 1, 5, 20, 30, 40]);
        expect(ours.map(item => item?.equipmentData?.offensiveBonuses?.ranged)).toEqual(bonuses);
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
