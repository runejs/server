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

    it('cooks with the odds of the source: a range where it differs, the Lumbridge range, cooking gauntlets', () => {
        expect(cookingOdds(food('rs:raw_shrimp'), 'fire')).toEqual([128, 512]);
        expect(cookingOdds(food('rs:raw_shrimp'), 'range')).toEqual([128, 512]);
        expect(cookingOdds(food('rs:raw_shrimp'), 'range', { lumbridge: true })).toEqual([138, 532]);
        expect(cookingOdds(food('rs:raw_swordfish'), 'range')).toEqual([30, 310]);
        expect(cookingOdds(food('rs:raw_lobster'), 'fire', { gauntlets: true })).toEqual([55, 368]);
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
        expect(cookingRefusal(food('rs:raw_swordfish'), 'fire', 44, 'Swordfish')).toBe('You need a Cooking level of 45 to cook swordfish.');
        expect(cookingRefusal(food('rs:raw_swordfish'), 'fire', 45, 'Swordfish')).toBeNull();
    });

    it('says what 2004scape says, and its defaults where a food has none', () => {
        expect(cookingLines(food('rs:raw_shrimp'), 'fire', 'Shrimps')).toEqual({
            cooking: 'You cook the shrimps on the fire...',
            cooked: 'The shrimps are now nicely cooked.',
            burnt: 'You accidentally burn the shrimps.',
        });
        expect(cookingLines(food('rs:raw_beef'), 'range', 'Cooked meat').cooking).toBe('You cook the meat on the stove...');
        expect(cookingLines(food('rs:raw_trout'), 'range', 'Trout').cooking).toBe('You put the trout on the stove.');
        expect(cookingLines(food('rs:seaweed'), 'fire', 'Soda ash').burnt).toBeNull();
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
