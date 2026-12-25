import * as registry from '../../../../../data/config/item-registry.json';
import { COCKTAILS, MIXING_XP } from './cocktails';

const known = new Set(JSON.stringify(registry).match(/rs:[a-z0-9_:]+/g));

describe('the gnome cocktails', () => {
    // tip.it's guide of late 2006: the Cooking level, the XP, what goes in and what finishes it
    it.each([
        ['rs:fruit_blast', 6, 50, 'pineapple lemon orange', 'lemon_slices'],
        ['rs:pineapple_punch', 8, 70, 'pineapple pineapple orange lemon', 'lime_chunks pineapple_chunks orange_slices'],
        ['rs:wizard_blizzard', 18, 110, 'vodka vodka gin orange lime lemon', 'pineapple_chunks lime_slices'],
        ['rs:short_green_guy', 20, 120, 'vodka lime lime lime', 'lime_slices equa_leaves'],
        ['rs:drunk_dragon', 32, 160, 'vodka gin dwellberries', 'pineapple_chunks pot_of_cream'],
        ['rs:choc_saturday', 33, 170, 'whisky equa_leaves bucket_of_milk chocolate_bar', 'chocolate_dust pot_of_cream'],
        ['rs:blurberry_special', 37, 180, 'vodka brandy gin orange lemon lemon', 'orange_chunks lemon_chunks lime_slices equa_leaves'],
    ])('%s at level %d for %d', (drink, level, experience, goesIn, finishes) => {
        const cocktail = COCKTAILS.find(each => each.drink === drink)!;
        expect([cocktail.level, cocktail.experience]).toEqual([level, experience]);
        const poured = cocktail.ingredients.flatMap(({ item, amount }) => new Array<string>(amount).fill(item.slice(3)));
        expect(poured.join(' ')).toBe(goesIn);
        expect(cocktail.garnishes.map(({ item }) => item.slice(3)).join(' ')).toBe(finishes);
        expect(cocktail.experience).toBeGreaterThan(MIXING_XP);
    });

    it('are of items there are, each under a picture of its own', () => {
        for (const { ingredients, garnishes, drink, mixed, picture, black, heated } of COCKTAILS) {
            const items = [
                ...ingredients.flatMap(({ item, black: missing }) => [item, missing]),
                ...garnishes.map(({ item }) => item),
                ...[drink, mixed, picture, black, heated?.poured, heated?.next].filter((key): key is string => key !== undefined),
            ];
            expect(items.filter(key => !known.has(key))).toEqual([]);
        }
        const pictures = COCKTAILS.flatMap(({ button, ingredients }) => [button, ...ingredients.map(({ picture }) => picture)]);
        expect(new Set(pictures).size).toBe(pictures.length);
    });
});
