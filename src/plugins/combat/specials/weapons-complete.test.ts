import { readdirSync } from 'fs';
import { join, resolve } from 'path';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { firesFrom, projectileOf } from '../core/ammunition';
import { isSpecialAttackKey } from '../core/specials';

/**
 * Every weapon with a special of its own, and every bow with something to fire: fourteen specials were silent from the start and
 * four missing, and Karil's crossbow could not be fired.
 */

/**
 * The weapons in the 435 cache that the OSRS wiki lists as having a special attack, with their poisoned kinds (Category:Weapons with
 * Special attacks, read 23 December 2026: 128 weapons, these with an id the 435 has).
 */
const WITH_A_SPECIAL = [
    'rs:abyssal_whip',
    'rs:bone_dagger',
    'rs:bone_dagger_p',
    'rs:bone_dagger_p_plus',
    'rs:bone_dagger_p_plus_plus',
    'rs:darklight',
    'rs:dorgeshuun_c_bow',
    'rs:dragon_2h_sword',
    'rs:dragon_axe',
    'rs:dragon_battleaxe',
    'rs:dragon_dagger',
    'rs:dragon_dagger:p',
    'rs:dragon_dagger:p+',
    'rs:dragon_dagger:p++',
    'rs:dragon_halberd',
    'rs:dragon_longsword',
    'rs:dragon_mace',
    'rs:dragon_scimitar',
    'rs:dragon_spear',
    'rs:dragon_spear:p',
    'rs:dragon_spear_kp',
    'rs:dragon_spear_p_plus',
    'rs:dragon_spear_p_plus_plus',
    'rs:excalibur',
    'rs:granite_maul',
    'rs:magic_longbow',
    'rs:magic_shortbow',
    'rs:rune_claws',
    'rs:rune_thrownaxe',
    'rs:seercull',
];

/** The crystal bow needs no arrows and wears down as it fires, which is not built (plans, combat-hits.md row 36). */
const FIRES_ITS_OWN = /^rs:(new_)?crystal_bow/;

describe('the weapons', () => {
    let items: Record<string, ItemDetails>;

    beforeAll(async () => {
        for (const file of readdirSync(__dirname).filter(name => name.endsWith('.plugin.ts'))) {
            require(join(__dirname, file));
        }
        const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
        ({ items } = await loadItemConfigurations(resolve('data/config/items'), registry));
    });

    it('that have a special in the 435 have it in ours', () => {
        const without = WITH_A_SPECIAL.filter(key => !items[key]?.equipmentData?.weaponInfo?.special_attack);
        expect(without).toEqual([]);
    });

    it('name a special that some plugin performs', () => {
        const unknown = Object.values(items).flatMap(({ key, equipmentData }) => {
            const special = equipmentData?.weaponInfo?.special_attack;
            return special && !isSpecialAttackKey(special.key) ? [`${key}: ${special.key}`] : [];
        });
        expect(unknown).toEqual([]);
    });

    // Lost City 377 and Old School's own cache have level 40 for them, and the arrows' own words are "Can only be fired with yew or magic bows."
    it('fire ice arrows with a look of their own, and only from a yew bow up', () => {
        const level = (key: string) => items[key].equipmentData?.requirements?.skills?.ranged ?? 1;
        const ice = items['rs:ice_arrows'];
        const bows = ['maple_shortbow', 'maple_longbow', 'yew_shortbow', 'yew_longbow', 'magic_shortbow', 'magic_longbow'];
        const firing = bows.filter(bow => firesFrom(items[`rs:${bow}`], ice) && level('rs:ice_arrows') <= level(`rs:${bow}`));
        expect(firing).toEqual(['yew_shortbow', 'yew_longbow', 'magic_shortbow', 'magic_longbow']);
        expect(projectileOf(ice)).toEqual({ launch: 25, travel: 16 });
    });

    it('that fire from the quiver have something to fire', () => {
        const level = (item: ItemDetails) => item.equipmentData?.requirements?.skills?.ranged ?? 1;
        const quivers = Object.values(items).filter(item => item.groups.includes('quiver'));
        const idle = Object.values(items).filter(item => {
            const weapon = item.equipmentData?.weaponInfo;
            if (weapon?.style !== 'bow' && weapon?.style !== 'crossbow') {
                return false;
            }
            return !quivers.some(ammo => firesFrom(item, ammo) && level(ammo) <= level(item));
        });
        expect(idle.map(({ key }) => key).filter(key => !FIRES_ITS_OWN.test(key))).toEqual([]);
    });
});
