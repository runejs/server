import { readFileSync } from 'fs';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import * as data from '../../../../data/config/cooking.json';
import { LUMBRIDGE_RANGE, cookableKeys, cookingLines, cookingOdds, cookingRefusal, cooks, foodFor, sourceOf } from './cooking';

const food = (key: string) => foodFor(key)!;

describe('cooking', () => {
    it("rolls as the game's stat_random: low at level 1, high at 99, out of 256", () => {
        expect(statRandomOdds(1, 128, 512)).toBe(129);
        expect(statRandomOdds(99, 128, 512)).toBe(513);
        expect(statRandomOdds(50, 128, 512)).toBe(Math.floor((128 * 49) / 98) + Math.floor((512 * 49) / 98) + 1);
    });

    it('always cooks a food that only changes, and never one set to burn', () => {
        expect(cooks(1, [1, 1])).toBe(true);
        expect(cooks(99, [0, 0])).toBe(false);
        expect(food('rs:cooked_meat')).toMatchObject({ cooked: 'rs:burnt_meat', experience: 0, fire: [1, 1] });
    });

    it('gives 30 experience for a lava eel, as in October 2006 (tip.it, 1 November 2006)', () => {
        expect(food('rs:raw_lava_eel')).toMatchObject({ level: 53, experience: 30 });
    });

    it('cooks with the odds of the source: a range where it differs, the Lumbridge range, cooking gauntlets', () => {
        expect(cookingOdds(food('rs:raw_shrimp'), 'fire')).toEqual([128, 512]);
        expect(cookingOdds(food('rs:raw_shrimp'), 'range')).toEqual([128, 512]);
        expect(cookingOdds(food('rs:raw_shrimp'), 'range', { lumbridge: true })).toEqual([138, 532]);
        expect(cookingOdds(food('rs:raw_swordfish'), 'range')).toEqual([30, 310]);
        expect(cookingOdds(food('rs:raw_lobster'), 'fire', { gauntlets: true })).toEqual([55, 368]);
        expect(cookingOdds(food('rs:raw_swordfish'), 'fire', { gauntlets: true })).toEqual([30, 310]);
        expect(cookingOdds(food('rs:raw_monkfish'), 'fire', { gauntlets: true })).toEqual([24, 290]);
    });

    it('cooks on fires and ranges, the Lumbridge range among them', () => {
        expect(sourceOf(2732)).toBe('fire');
        expect(sourceOf(2728)).toBe('range');
        expect(sourceOf(LUMBRIDGE_RANGE)).toBe('range');
        expect(sourceOf(1)).toBeNull();
    });

    it("refuses with the game's reasons: the wrong source, a food never cooked, a level too low", () => {
        expect(cookingRefusal(food('rs:bread_dough'), 'fire', 99, 'Bread')).toBe('You need a proper oven to cook that.');
        expect(cookingRefusal(food('rs:bread_dough'), 'range', 1, 'Bread')).toBeNull();
        expect(cookingRefusal(food('rs:raw_oomlie'), 'fire', 99, '')).toMatch(/far too delicate/);
        // Recorded: 'You need a Cooking level of 80 to cook a shark.'
        expect(cookingRefusal(food('rs:raw_swordfish'), 'fire', 44, 'Swordfish')).toBe(
            'You need a Cooking level of 45 to cook a swordfish.',
        );
        expect(cookingRefusal(food('rs:raw_swordfish'), 'fire', 45, 'Swordfish')).toBeNull();
    });

    it("says only the result, as recorded, with each food's own line where it has one", () => {
        expect(cookingLines(food('rs:raw_shrimp'), 'fire', 'Shrimps')).toEqual({
            cooking: null,
            cooked: 'You successfully cook some shrimps.',
            burnt: 'You accidentally burn the shrimps.',
        });
        expect(cookingLines(food('rs:raw_trout'), 'range', 'Trout')).toEqual({
            cooking: null,
            cooked: 'You successfully cook a trout.',
            burnt: 'You accidentally burn the trout.',
        });
        expect(cookingLines(food('rs:raw_tuna'), 'fire', 'Tuna').cooked).toBe('You manage to cook a tuna.');
        // On film, 18 July 2006; a burnt one has the common line
        expect(cookingLines(food('rs:raw_lobster'), 'fire', 'Lobster')).toEqual({
            cooking: null,
            cooked: 'You roast a lobster.',
            burnt: 'You accidentally burn the lobster.',
        });
        // On film, 17 October 2006: not "the cooked chicken"
        expect(cookingLines(food('rs:raw_chicken'), 'range', 'Cooked chicken')).toMatchObject({
            cooked: 'You cook some chicken.',
            burnt: 'You accidentally burn the chicken.',
        });
        expect(cookingLines(food('rs:raw_beef'), 'range', 'Cooked meat').cooked).toBe('You cook a piece of beef.');
        expect(cookingLines(food('rs:cooked_meat'), 'fire', 'Burnt meat').cooked).toBe('You deliberately burn the nicely cooked meat.');
        expect(cookingLines(food('rs:uncooked_berry_pie'), 'range', 'Redberry pie').cooked).toBe(
            'You successfully bake a delicious redberry pie.',
        );
        expect(cookingLines(food('rs:seaweed'), 'fire', 'Soda ash').burnt).toBeNull();
    });

    it('gives the bakes and stews their 2006 XP', () => {
        expect(
            [
                'rs:uncooked_stew',
                'rs:uncooked_curry',
                'rs:uncooked_berry_pie',
                'rs:uncooked_meat_pie',
                'rs:uncooked_apple_pie',
                'rs:uncooked_pizza',
                'rs:uncooked_cake',
            ].map(key => food(key).experience),
        ).toEqual([117, 280, 78, 110, 130, 143, 180]);
    });

    it('names only items the game has', async () => {
        const registry = new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')), { readonly: true });
        const { items } = await loadItemConfigurations('data/config/items', registry);
        const named = cookableKeys().flatMap(key => {
            const entry = food(key);
            return [key, entry.cooked, entry.burnt, entry.also].filter((each): each is string => !!each);
        });
        expect(named.filter(key => !items[key])).toEqual([]);
        expect(data.sources.fire.length + data.sources.range.length).toBeGreaterThan(30);
    });
});
