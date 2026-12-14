import { isThrownWeapon } from '@plugins/combat/core/weapons';
import { Filestore } from '@runejs/filestore';
import { type ItemDetails, loadItemConfigurations, resolveItem } from './item-config';

/**
 * Items found by game id must be the items the game means by it. `findItem(id)` takes the last key loaded with that
 * id and merges the cache's definition over it (`resolveItem`), so a second key for the id (an icon, a skill guide's
 * picture) or a key on the wrong id gives the real item another's name, weight, examine and equipment, as the
 * leather boots were left unwearable.
 */

/**
 * Keys that, read as words, are not the cache's name for their item, and why that is right. Listed by key, not
 * id, so another key taking one of these ids is still caught.
 */
const NAMED_OTHERWISE: Array<[keys: string[], reason: string]> = [
    [
        [
            'rs:grimy_guam',
            'rs:grimy_marrentill',
            'rs:grimy_tarromin',
            'rs:grimy_harralander',
            'rs:grimy_ranarr',
            'rs:grimy_irit',
            'rs:grimy_avantoe',
            'rs:grimy_kwuarm',
            'rs:grimy_cadantine',
            'rs:grimy_dwarf_weed',
            'rs:grimy_torstol',
            'rs:grimy_lantadyme',
            'rs:grimy_toadflax',
            'rs:grimy_snapdragon',
        ],
        'grimy herbs: the cache calls every one "Herb"',
    ],
    [['rs:vial:water'], 'the vial of water is the vial item water variation'],
    [['rs:herb_guam'], 'clean herbs are keyed herb_<name> in herbs.json'],
    [
        [
            'rs:bones_burnt',
            'rs:bones_bat',
            'rs:bones_big',
            'rs:bones_babydragon',
            'rs:bones_dragon',
            'rs:bones_wolf',
            'rs:bones_jogre',
            'rs:bones_zogre',
            'rs:bones_fayrg',
            'rs:bones_raurg',
            'rs:bones_ourg',
            'rs:bones_dagannoth',
            'rs:bones_wyvern',
        ],
        'bones keys put "bones" first',
    ],
    [
        [
            'rs:bones_monkey_small_ninja',
            'rs:bones_monkey_medium_ninja',
            'rs:bones_monkey_gorilla',
            'rs:bones_monkey_bearded_gorilla',
            'rs:bones_monkey_normal',
            'rs:bones_monkey_small_zombie',
            'rs:bones_monkey_large_zombie',
            'rs:bones_monkey_skeleton_gorilla',
        ],
        'monkey bones, one key for each monkey that drops them',
    ],
    [['rs:blue_wizard_hat', 'rs:black_wizard_hat'], 'the blue and black wizard hats, both "Wizard hat" in the cache'],
    [
        [
            'rs:adamant_thrownaxe',
            'rs:adamant_warhammer',
            'rs:dragon_dagger:p++',
            'rs:bronze_crossbow',
            'rs:iron_crossbow',
            'rs:steel_crossbow',
            'rs:mithril_crossbow',
            'rs:adamant_crossbow',
            'rs:rune_crossbow',
        ],
        "the cache abbreviates: Adamnt, Addy, Drag, c'bow, Mith",
    ],
    [
        [
            'rs:saradomin_platebody',
            'rs:saradomin_platelegs',
            'rs:saradomin_full_helm',
            'rs:saradomin_kiteshield',
            'rs:saradomin_plateskirt',
        ],
        'the cache abbreviates the Saradomin armour: plate, legs, full, kite, skirt',
    ],
    [
        [
            'rs:ranged_cape',
            'rs:ranged_cape_t',
            'rs:ranged_hood',
            'rs:runecrafting_cape',
            'rs:runecrafting_cape_t',
            'rs:construction_cape',
            'rs:construction_cape_t',
            'rs:construction_hood',
            'rs:woodcutting_cape_t',
            'rs:quest_cape',
            'rs:quest_hood',
        ],
        'skill capes: the cache abbreviates or says Ranging and Quest point',
    ],
    [
        ['rs:amulet_of_glory:charged_1', 'rs:amulet_of_glory:charged_2', 'rs:amulet_of_glory:charged_3', 'rs:amulet_of_glory:charged_4'],
        'amulet of glory charges, numbered in the cache',
    ],
    [
        ['rs:dharoks_axe:0', 'rs:dharoks_axe:1', 'rs:dharoks_axe:2', 'rs:dharoks_axe:3', 'rs:dharoks_axe:4', 'rs:dharoks_axe:5'],
        "Dharok's greataxe and its wear, as the cache names them",
    ],
    [
        [
            'rs:cake:1',
            'rs:cake:2',
            'rs:chocolate_cake:1',
            'rs:chocolate_cake:2',
            'rs:plain_pizza:1',
            'rs:meat_pizza:1',
            'rs:anchovy_pizza:1',
            'rs:pineapple_pizza:1',
            'rs:meat_pie:1',
            'rs:redberry_pie:1',
            'rs:apple_pie:1',
            'rs:garden_pie:1',
            'rs:fish_pie:1',
            'rs:admiral_pie:1',
            'rs:wild_pie:1',
            'rs:summer_pie:1',
        ],
        'part-eaten cakes, pizzas and pies, variations of the whole',
    ],
    [
        [
            'rs:birds_nest_red_egg',
            'rs:birds_nest_green_egg',
            'rs:birds_nest_blue_egg',
            'rs:birds_nest_seeds',
            'rs:birds_nest_ring',
            'rs:birds_nest_empty',
            'rs:birds_egg_red',
            'rs:birds_egg_green',
            'rs:birds_egg_blue',
        ],
        'bird nests and eggs, one key for what each holds',
    ],
    [
        [
            'rs:agility_jump_yellow',
            'rs:agility_balance_yellow',
            'rs:agility_contortion_yellow',
            'rs:agility_jump_green',
            'rs:agility_balance_green',
            'rs:agility_contortion_green',
        ],
        'the agility arena icons, one key for each colour',
    ],
    [
        [
            'rs:wine',
            'rs:chicken',
            'rs:achey_logs',
            'rs:raw_slimy_eel',
            'rs:face_mask',
            'rs:ear_muffs',
            'rs:empty_oil_lantern',
            'rs:butter',
            'rs:baked_potato_with_butter',
            'rs:baked_potato_with_butter_and_cheese',
            'rs:granite',
            'rs:baked_potato_with_egg_and_tomato',
            'rs:baked_potato_with_mushroom_and_onion',
            'rs:baked_potato_with_tuna_and_sweetcorn',
            'rs:scrambled_egg_and_tomato',
            'rs:fried_mushroom_and_onion',
            'rs:tuna_and_sweetcorn',
            'rs:rune_gloves',
            'rs:fish_cake',
            'rs:jubbly',
        ],
        'the same item in other words: Jug of wine, Cooked chicken, Achey tree logs, Facemask, Pat of butter, Granite (500g)...',
    ],
    [['rs:poisonivy_berries'], 'the cache writes "Poisonivy berries"; the key follows it'],
    [['rs:harpie_bug_lanterns'], 'the unlit bug lantern, keyed for its lit form in the firemaking guide'],
    [['rs:jade_bolt'], "the key says jade bolt; the cache's 9237 is the enchanted Jade bolts (e)"],
];

/**
 * Items that must stack but do not, and why that is right.
 */
const UNSTACKED: Array<[ids: number[], reason: string]> = [];

const sing = (word: string): string => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);
const words = (text: string): string =>
    text
        .toLowerCase()
        .replace(/'/g, '')
        .replace(/\(([^)]*)\)/g, ' $1 ')
        .replace(/[^a-z0-9+]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(sing)
        .join(' ');
const keyWords = (key: string): string => {
    const [base, ...variation] = key.replace(/^rs:/, '').split(':');
    return words([base.replace(/_/g, ' '), ...variation.filter(part => part !== '0')].join(' '));
};

describe('items found by game id', () => {
    let items: Record<string, ItemDetails>;
    let itemIds: Record<number, string>;
    let filestore: Filestore;
    let resolve: (item: number | string) => ItemDetails | null;
    let configuredIds: number[];

    beforeAll(async () => {
        ({ items, itemIds } = await loadItemConfigurations('data/config/items/'));
        filestore = new Filestore('cache', { xteas: {} });
        resolve = item => resolveItem(item, { items, itemIds, fromCache: id => filestore.configStore.itemStore.getItem(id) });
        configuredIds = Object.keys(itemIds).map(Number);
    });

    const cacheItem = (id: number) => filestore.configStore.itemStore.getItem(id);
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
        const wearable = configuredIds.filter(id =>
            (cacheItem(id)?.widgetOptions ?? []).some(option => /^(wear|wield|equip)$/i.test(option ?? '')),
        );
        expect(unwearable(wearable)).toEqual([]);
    });

    it("resolve to a key named for the cache's item", () => {
        const allowed = new Set(NAMED_OTHERWISE.flatMap(([keys]) => keys));
        const misnamed = configuredIds
            .filter(id => cacheItem(id)?.name && !allowed.has(itemIds[id]))
            .filter(id => keyWords(itemIds[id]) !== words(cacheItem(id)!.name!))
            .map(id => `${id} "${cacheItem(id)!.name}" resolves to ${itemIds[id]}`);
        expect(misnamed).toEqual([]);
    });

    it('stack when the cache stacks them', () => {
        const allowed = new Set(UNSTACKED.flatMap(([ids]) => ids));
        const unstacked = configuredIds
            .filter(id => cacheItem(id)?.stackable && !allowed.has(id) && !resolve(id)?.stackable)
            .map(id => `${id} resolves to ${itemIds[id]}, unstackable`);
        expect(unstacked).toEqual([]);
    });

    it('stack when they are ammunition: everything for the quiver, thrown weapons and runes', () => {
        const allowed = new Set(UNSTACKED.flatMap(([ids]) => ids));
        const ammunition = Object.keys(items).filter(key => {
            const item = resolve(key);
            return item?.equipmentData?.equipmentSlot === 'quiver' || isThrownWeapon(item) || /^rs:[a-z]+_rune$/.test(key);
        });
        const unstacked = ammunition
            .map(key => resolve(key)!)
            .filter(item => !allowed.has(item.gameId) && !item.stackable)
            .map(item => `${item.gameId} ${item.key}, unstackable`);
        // Every kind is in the check, poisoned variations too
        expect(ammunition).toEqual(
            expect.arrayContaining([
                'rs:bronze_arrow:p',
                'rs:bronze_bolt:p',
                'rs:opal_bolt',
                'rs:bronze_dart:p',
                'rs:rune_knife:p',
                'rs:mithril_javelin:p',
                'rs:rune_thrownaxe',
                'rs:nature_rune',
            ]),
        );
        expect(unstacked).toEqual([]);
    });
});
