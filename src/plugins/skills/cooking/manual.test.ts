import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import * as churning from '../../../../data/config/churning.json';
import * as byHand from '../../../../data/config/cooking-recipes.json';
import * as cooking from '../../../../data/config/cooking.json';
import * as drinks from '../../../../data/config/drinks.json';

type Heals = number | [number, number];
interface Food {
    metadata?: { consume_effects?: { skills?: { hitpoints?: Heals } } };
}

/**
 * Jagex's own tables of what is cooked and what it heals (Cooking - Non-Members Food and Members Food, articles 1826 and 2049 of the
 * manual, 2 November 2006; the gnomes' and the ales, 1849 and 2060, 18 July 2006). A pie's, a pizza's or a cake's healing is a bite's.
 * Left out are the ones he is alone with against every other source: they are in plans/server/review/cooking.md.
 */
describe("food as Jagex's manual has it", () => {
    const folder = join('data', 'config', 'items');
    const foods: Record<string, Food> = Object.assign(
        {},
        ...readdirSync(folder, { recursive: true, encoding: 'utf-8' })
            .filter(file => file.endsWith('.json'))
            .map(file => JSON.parse(readFileSync(join(folder, file), 'utf8'))),
    );
    const cooked = Object.values(cooking.items) as { cooked?: string; level?: number; experience?: number }[];
    const heals = (key: string) => foods[key.replace(/:0$/, '')]?.metadata?.consume_effects?.skills?.hitpoints;

    it.each([
        ['rs:anchovies', 1, 30, 1],
        ['rs:cooked_meat', 1, 30, 3],
        ['rs:shrimps', 1, 30, 3],
        ['rs:chicken', 1, 30, 3],
        ['rs:bread', 1, 40, 5],
        ['rs:sardine', 1, 40, 4],
        ['rs:herring', 5, 50, 5],
        ['rs:baked_potato', 7, 15, 4],
        ['rs:redberry_pie:0', 10, 78, 5],
        ['rs:mackerel', 10, 60, 6],
        ['rs:thin_snail_meat', 12, 70, [5, 7]],
        ['rs:scrambled_egg', 13, 50, 5],
        ['rs:trout', 15, 70, 7],
        ['rs:spider_on_stick:6297', 16, 80, [7, 10]],
        ['rs:lean_snail_meat', 17, 80, [6, 8]],
        ['rs:cod', 18, 75, 7],
        ['rs:pike', 20, 80, 8],
        ['rs:meat_pie:0', 20, 110, 6],
        ['rs:cooked_crab_meat', 21, 100, 2],
        ['rs:fat_snail_meat', 22, 95, [7, 9]],
        ['rs:salmon', 25, 90, 9],
        ['rs:stew', 25, 117, 11],
        ['rs:cooked_slimy_eel', 28, 95, [6, 10]],
        ['rs:tuna', 30, 100, 10],
        ['rs:apple_pie:0', 30, 130, 7],
        ['rs:fish_cake', 31, 100, 11],
        ['rs:garden_pie:0', 34, 138, 6],
        ['rs:plain_pizza:0', 35, 143, 7],
        ['rs:cave_eel', 38, 115, [7, 11]],
        ['rs:lobster', 40, 120, 12],
        ['rs:fried_onion', 42, 60, 5],
        ['rs:bass', 43, 130, 13],
        ['rs:swordfish', 45, 140, 14],
        ['rs:fried_mushroom', 46, 60, 5],
        ['rs:fish_pie:0', 47, 164, 6],
        ['rs:cooked_oomlie_wrap', 50, 30, 14],
        ['rs:lava_eel', 53, 30, 11],
        ['rs:curry', 60, 280, 19],
        ['rs:monkfish', 62, 150, 16],
        ['rs:admiral_pie:0', 70, 210, 8],
        ['rs:shark', 80, 210, 20],
        ['rs:sea_turtle', 82, 211.3, 21],
        ['rs:wild_pie:0', 85, 240, 11],
        ['rs:manta_ray', 91, 216.3, 22],
        ['rs:summer_pie:0', 95, 260, 11],
    ] as [string, number, number, Heals][])('%s: Cooking %d, %d experience', (key, level, experience, healing) => {
        const rows = cooked.filter(row => row.cooked === key);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(row => row.level === level && row.experience === experience)).toBe(true);
        expect(heals(key)).toEqual(healing);
    });

    it.each([
        ['rs:fruit_batta', 11],
        ['rs:cheese_plus_tom_batta', 11],
        ['rs:worm_batta', 11],
        ['rs:vegetable_batta', 11],
        ['rs:toad_batta', 11],
        ['rs:chocolate_bomb', 15],
        ['rs:tangled_toad_s_legs', 15],
        ['rs:worm_hole', 12],
        ['rs:veg_ball', 12],
        ['rs:worm_crunchies', 8],
        ['rs:toad_crunchies', 8],
        ['rs:chocchip_crunchies', 7],
        ['rs:spicy_crunchies', 7],
        ['rs:pineapple_pizza', 11],
        ['rs:ugthanki_kebab', 19],
        ['rs:chilli_potato', 14],
        ['rs:jubbly', 15],
        // Not a cook's: his page on holiday things (article 2529)
        ['rs:easter_egg', 12],
    ])('%s heals %d', (key, healing) => {
        expect(heals(key)).toBe(healing);
    });

    it.each([
        ['rs:cider', 1],
        ['rs:dwarven_stout', 1],
        ['rs:asgarnian_ale', 1],
        ['rs:greenman_s_ale', 1],
        ['rs:wizards_mind_bomb', 1],
        ['rs:dragon_bitter', 1],
        ['rs:moonlight_mead', 4],
        ['rs:axemans_folly', 1],
        ['rs:chefs_delight', 1],
        ['rs:slayers_respite', 1],
        ['rs:wine', 11],
        ['rs:half_full_wine_jug', 7],
        ['rs:nettle_tea', 3],
        // The guide's drinks for members (2375) and for all (2388), 14 July 2006
        ['rs:bandit_s_brew', 3],
        ['rs:cup_of_tea', 3],
        ['rs:beer', 1],
    ] as const)('%s heals %d', (key, healing) => {
        expect(drinks[key].heal).toEqual([['hitpoints', healing, 0]]);
    });

    it.each([
        ['rs:baked_potato_with_butter', 95.5],
        ['rs:baked_potato_with_butter_and_cheese', 199.5],
        ['rs:chilli_potato', 165.5],
        ['rs:baked_potato_with_egg_and_tomato', 195.5],
        ['rs:baked_potato_with_mushroom_and_onion', 270.5],
        ['rs:baked_potato_with_tuna_and_sweetcorn', 309.5],
    ])('%s from nothing: %d experience, all that goes into it made as well', (key, total) => {
        const churned = churning.makes as Record<string, unknown>;
        const milk = churning.from['rs:bucket_of_milk'].into as Record<string, { experience: number }>;
        // The first way there is, and all that goes into it
        const worth = (item: string): number => {
            if (item in churned) {
                return milk[item].experience;
            }
            const recipe = (byHand.recipes as { makes: string; use: string[]; experience?: number }[]).find(({ makes }) => makes === item);
            if (recipe) {
                return (recipe.experience ?? 0) + recipe.use.reduce((sum, used) => sum + worth(used), 0);
            }
            return cooked.find(row => row.cooked === item)?.experience ?? 0;
        };
        expect(worth(key)).toBeCloseTo(total, 5);
    });
});
