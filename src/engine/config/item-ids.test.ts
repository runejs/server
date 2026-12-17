import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { isThrownWeapon } from '@plugins/combat/core/weapons';
import { Filestore } from '@runejs/filestore';
import { type ItemDetails, loadItemConfigurations, resolveItem } from './item-config';
import { ItemRegistry } from './item-registry';

/**
 * Items found by game id must be the items the game means by it. The registry gives every id one key, and the key's
 * config (its `cache` block imported from the 435 cache) is all the server knows of the item, so a key on the wrong
 * id gives the real item another's name, weight, examine and equipment, as the leather boots were left unwearable.
 * The name and equipment checks cover the curated item files; the entries under imported/ are the import's
 * uncurated output, keyed from the cache's names.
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
    [['rs:shears:5603'], 'the Recruitment Drive pair; rs:shears is the shears the general store sells (1735)'],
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
const UNSTACKED: Array<[ids: number[], reason: string]> = [
    [[7170], 'the mud pie is thrown one at a time; the cache does not stack it'],
    [[9419], 'the mith grapple with its rope tied, worn in the quiver one at a time; the cache does not stack it'],
];

/**
 * Items the game lets a player eat that cannot be eaten here yet, and why.
 */
const NOT_EATEN_YET: Array<[ids: number[], reason: string]> = [
    [
        [247, 464, 1883, 1967, 1971, 2379, 2398],
        'their own effects in 2004scape, not built: jangerberries, strange fruit, the bad ugthanki kebab, the Draynor cabbage, kebab, rock cake, nightshade',
    ],
    [
        [403, 1851, 1869, 1871, 1875, 1942, 1957, 1984, 2114],
        '2004scape has no eat row for them: edible seaweed, tenti pineapple, chopped and raw vegetables, rotten apple, a whole pineapple',
    ],
    [
        [
            2152, 2154, 2156, 2158, 2160, 2162, 2173, 2179, 2181, 2183, 2185, 2187, 2189, 2191, 2193, 2195, 2197, 2203, 2205, 2207, 2209,
            2211, 2213, 2215, 2217, 2219, 2221, 2223, 2225, 2227, 2229, 2231, 2233, 2235, 2237, 2239, 2241, 2243, 2245, 2251, 2253, 2255,
            2257, 2259, 2261, 2263, 2265, 2267, 2269, 2271, 2273, 2275, 2277, 2279, 2281,
        ],
        'gnome cooking (battas, crunchies, bowls, toad legs, worms), not built',
    ],
    [
        [
            3146, 3151, 3162, 3168, 3177, 3228, 3373, 3381, 4012, 4014, 4291, 4293, 4485, 4517, 4558, 4559, 4560, 4561, 4562, 4563, 4564,
            4608, 4620, 5004, 5504, 5733, 5972, 5982, 5984, 5988, 6202, 6206, 6297, 6299, 6311, 6469, 6701, 6768, 6794, 6883, 6961, 6962,
            6963, 6965, 6969, 7054, 7062, 7070, 7086, 7088, 7223, 7228, 7479, 7509, 7510, 7521, 7523, 7524, 7525, 7526, 7572, 7573, 7574,
            7575, 7579, 7928, 7929, 7930, 7931, 7932, 7933, 7934, 7943, 9052, 9475, 9527, 9529, 9531, 9533, 9535, 9538, 9540, 9542, 9544,
            9547, 9549, 9551, 9553,
        ],
        'foods that came after 2004scape, not configured yet',
    ],
];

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
    const [base, ...variation] = key.replace(/^[a-z0-9_]+:/, '').split(':');
    return words([base.replace(/_/g, ' '), ...variation.filter(part => part !== '0')].join(' '));
};

describe('items found by game id', () => {
    let items: Record<string, ItemDetails>;
    let itemIds: Record<number, string>;
    let filestore: Filestore;
    let resolve: (item: number | string) => ItemDetails | null;
    let configuredIds: number[];
    let curatedIds: number[];

    beforeAll(async () => {
        const registry = ItemRegistry.load('data/config/item-registry.json', { readonly: true });
        ({ items, itemIds } = await loadItemConfigurations('data/config/items/', registry));
        filestore = new Filestore('cache', { xteas: {} });
        resolve = item => resolveItem(item, { items, itemIds });
        configuredIds = Object.keys(itemIds).map(Number);
        const importedDir = 'data/config/items/imported';
        const imported = new Set(
            readdirSync(importedDir).flatMap(file => Object.keys(JSON.parse(readFileSync(join(importedDir, file), 'utf8')))),
        );
        // A note shares its item's file; a stack size id is only what the client draws for an amount, never held.
        const curated = (key: string) => !imported.has(key.replace(/:noted$/, '')) && !/:stack_\d+$/.test(key);
        curatedIds = configuredIds.filter(id => curated(itemIds[id]));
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
        const wearable = curatedIds.filter(id =>
            (cacheItem(id)?.widgetOptions ?? []).some(option => /^(wear|wield|equip)$/i.test(option ?? '')),
        );
        expect(unwearable(wearable)).toEqual([]);
    });

    it("resolve to a key named for the cache's item", () => {
        const allowed = new Set(NAMED_OTHERWISE.flatMap(([keys]) => keys));
        const misnamed = curatedIds
            .filter(id => cacheItem(id)?.name && !allowed.has(itemIds[id]))
            .filter(id => keyWords(itemIds[id]) !== words(cacheItem(id)!.name!))
            .map(id => `${id} "${cacheItem(id)!.name}" resolves to ${itemIds[id]}`);
        expect(misnamed).toEqual([]);
    });

    it('draw the colour their key names, where the key names a hue and the item is recoloured', () => {
        // RuneScape HSL keeps the hue in the top six bits (0 to 63); the hues each colour word may draw.
        const HUES: Record<string, [number, number][]> = {
            red: [
                [0, 3],
                [58, 63],
            ],
            orange: [[3, 8]],
            yellow: [[6, 14]],
            green: [[15, 30]],
            blue: [[31, 46]],
            purple: [[47, 57]],
        };
        const contradicted = curatedIds.flatMap(id => {
            const key = itemIds[id];
            const colour = key
                .replace(/^[a-z0-9_]+:/, '')
                .split(/[_:]/)
                .find(word => HUES[word]);
            const recolour = items[key]?.definition?.replacedColors?.[0];
            if (!colour || !recolour) {
                return [];
            }
            const hue = recolour[1] >> 10;
            return HUES[colour].some(([low, high]) => hue >= low && hue <= high) ? [] : [`${key} (${id}) draws hue ${hue}, not ${colour}`];
        });
        expect(contradicted).toEqual([]);
    });

    it('can be eaten when the game lets a player eat them', () => {
        const allowed = new Set(NOT_EATEN_YET.flatMap(([ids]) => ids));
        const uneatable: string[] = [];
        for (let id = 0; id < 20000; id++) {
            if (allowed.has(id) || !(cacheItem(id)?.widgetOptions ?? []).some(option => /^eat$/i.test(option ?? ''))) {
                continue;
            }
            const item = resolve(id);
            if (!(item?.consumable && item.metadata?.consume_effects?.skills)) {
                uneatable.push(`${id} "${cacheItem(id)!.name}" resolves to ${itemIds[id] ?? 'no key'}`);
            }
        }
        expect(uneatable).toEqual([]);
    });

    it('heal only as something the game lets a player eat or drink', () => {
        const misplaced = Object.entries(items)
            .filter(([, item]) => item.metadata?.consume_effects?.skills && item.gameId !== undefined)
            .filter(([, item]) => !(cacheItem(item.gameId)?.widgetOptions ?? []).some(option => /^(eat|drink)$/i.test(option ?? '')))
            .map(([key, item]) => `${key} heals, on ${item.gameId} "${cacheItem(item.gameId)?.name}"`);
        expect(misplaced).toEqual([]);
    });

    it('group every off-hand shield and defender as one, and nothing else in the off hand', () => {
        // How a player blocks reads these groups: a shield blocks as a shield, a defender parries
        const shieldGroups = ['shield', 'sq_shield', 'kiteshield'];
        const misgrouped = Object.entries(items)
            .filter(([, item]) => item.equipmentData?.equipmentSlot === 'off_hand' && item.gameId !== undefined)
            .filter(([, item]) => {
                const name = (cacheItem(item.gameId)?.name ?? '').toLowerCase();
                const groups = item.groups ?? [];
                // The cache shortens some ("Saradomin kite")
                const shield = /shield|kite|toktz-ket-xil/.test(name);
                const defender = /defender/.test(name);
                return groups.some(group => shieldGroups.includes(group)) !== shield || groups.includes('defender') !== defender;
            })
            .map(([key, item]) => `${key} "${cacheItem(item.gameId)?.name}" ${JSON.stringify(item.groups ?? [])}`);
        expect(misgrouped).toEqual([]);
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
