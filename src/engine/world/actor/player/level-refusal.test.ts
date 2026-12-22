import { join } from 'path';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { levelRefusal } from './level-refusal';

/** The items' own files, for the order and the levels in them are half of what is said. */
describe('an item above a player’s level', () => {
    let items: Record<string, ItemDetails>;
    const levelsOf = (key: string) => items[key].equipmentData?.requirements?.skills ?? {};
    const needs = (key: string): string => {
        const [first, second, ...more] = levelRefusal(key, levelsOf(key));
        expect([first, more]).toEqual(['You are not a high enough level to use this item.', []]);
        return second.replace(/^You need to have (.*)\.$/, '$1');
    };

    beforeAll(async () => {
        const registry = ItemRegistry.load(join('data', 'config', 'item-registry.json'), { readonly: true });
        ({ items } = await loadItemConfigurations(join('data', 'config', 'items'), registry));
    });

    it.each([
        // Recorded
        ['rs:studded_chaps', 'a ranged level of 20'],
        ['rs:studded_body', 'a ranged level of 20 and a defence level of 20'],
        ['rs:new_crystal_bow', 'a ranged level of 70 and an agility level of 50'],
        // Lost City 377
        ['rs:rune_scimitar', 'an attack level of 40'],
        ['rs:abyssal_whip', 'an Attack level of 70'],
        ['rs:dragon_med_helm', 'a Defence level of 60'],
        ['rs:rune_halberd', 'an attack level of 40 and a strength level of 20'],
        ['rs:willow_shortbow', 'a Ranged level of 20'],
        ['rs:coif', 'a Ranged level of 20'],
        ['rs:green_d_hide_chaps', 'a ranged level of 40'],
        ['rs:d_hide_chaps_g', 'a ranged level of 40'],
        ['rs:green_d_hide_body', 'a ranged level of 40 and a defence level of 40'],
        ['rs:karils_crossbow', 'a ranged level of 70'],
        ['rs:hardleather_body', 'a defence level of 10'],
        ['rs:snakeskin_body', 'a defence and ranged level of 30'],
        ['rs:battlestaff', 'a Magic level of 30 and an Attack level of 30'],
        ['rs:mystic_mud_staff', 'a Magic level of 40 and an Attack level of 40'],
        ['rs:mystic_robe_top', 'a magic level of 40 and a defence level of 20'],
        ['rs:enchanted_top', 'a Magic level of 40 and a Defence level of 20'],
        ['rs:splitbark_body', 'a magic level of 40 and a defence level of 40'],
        ['rs:dharoks_axe:3', 'an attack level and strength level of 70'],
        ['rs:torags_hammers', 'an attack level and strength level of 70'],
        ['rs:ahrims_staff', 'an attack level and magic level of 70'],
        ['rs:ahrims_hood_50', 'a defence level and magic level of 70'],
        ['rs:karils_leathertop', 'a defence level and ranged level of 70'],
        ['rs:granite_maul', 'Attack and Strength levels of 50'],
        ['rs:mithril_pickaxe', 'an attack level of 20'],
    ])('is refused for %s with %s', (key, line) => {
        expect(needs(key)).toBe(line);
    });

    it.each([
        ['rs:nose_peg', 'You need a Slayer level of 60 to use that item.'],
        ['rs:leaf_bladed_spear', 'You need a Slayer level of 55 and a Attack level of 50 to use that item.'],
        ['rs:slayer_staff', 'You need a Slayer level of 55 and a Magic level of 50 to use that item.'],
    ])('has one line for %s, a Slayer item', (key, line) => {
        expect(levelRefusal(key, levelsOf(key))).toEqual([line]);
    });

    it('is refused for a used piece of Barrows as for a new one, though its levels only come with its family', () => {
        const used = levelRefusal('rs:torags_hammer_75', levelsOf('rs:torags_hammers'));
        expect(used).toEqual(levelRefusal('rs:torags_hammers', levelsOf('rs:torags_hammers')));
    });

    it('is never refused for a level of 1, which everybody has', () => {
        const refused = Object.keys(items).filter(key => Object.values(levelsOf(key)).some(level => level > 1));
        expect(refused.length).toBeGreaterThan(500);
        const odd = refused
            .map(key => [key, ...levelRefusal(key, levelsOf(key))])
            .filter(lines => /of 1\b|undefined|\ba [AEIae]/.test(lines.join(' ')));
        expect(odd.filter(([key]) => !('slayer' in levelsOf(key)))).toEqual([]);
    });
});
