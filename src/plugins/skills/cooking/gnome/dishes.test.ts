import * as cooking from '../../../../../data/config/cooking.json';
import * as registry from '../../../../../data/config/item-registry.json';
import { HALF_BAKING_XP, KINDS } from './dishes';
import { SPICE } from './gnome-screen';

const known = new Set(JSON.stringify(registry).match(/rs:[a-z0-9_:]+/g));
const foods = cooking.items as unknown as Record<string, { cooked: string; also?: string; needsRoom?: boolean; experience: number }>;
const DISHES = KINDS.flatMap(kind => kind.dishes.map(dish => ({ kind, dish })));

describe('the gnome dishes', () => {
    // tip.it's guide of 28 September 2006: the Cooking level, the XP, what goes in and what completes it
    it.each([
        ['rs:toad_crunchies', 10, 100, '2 toads_legs, 1 gnome_spice', '1 equa_leaves'],
        ['rs:spicy_crunchies', 12, 102, '1 gnome_spice, 2 equa_leaves', '1 gnome_spice'],
        ['rs:worm_crunchies', 14, 104, '1 gnome_spice, 2 king_worm, 1 equa_leaves', '1 gnome_spice'],
        ['rs:chocchip_crunchies', 16, 106, '2 chocolate_bar, 1 gnome_spice', '1 chocolate_dust'],
        ['rs:fruit_batta', 25, 150, '1 pineapple_chunks, 1 orange_chunks, 1 lime_chunks, 4 equa_leaves', '1 gnome_spice'],
        ['rs:toad_batta', 26, 152, '1 equa_leaves, 1 toads_legs, 1 gnome_spice, 1 cheese', ''],
        ['rs:worm_batta', 27, 154, '1 gnome_spice, 1 king_worm, 1 cheese', '1 equa_leaves'],
        ['rs:vegetable_batta', 28, 156, '2 tomato, 1 onion, 1 cabbage, 1 dwellberries, 1 cheese', '1 equa_leaves'],
        ['rs:cheese_plus_tom_batta', 29, 158, '1 tomato, 1 cheese', '1 equa_leaves'],
        ['rs:worm_hole', 30, 170, '4 king_worm, 2 onion, 1 gnome_spice', '1 equa_leaves'],
        ['rs:veg_ball', 35, 175, '2 onion, 2 potato, 1 gnome_spice', '1 equa_leaves'],
        ['rs:tangled_toad_s_legs', 40, 185, '4 toads_legs, 2 cheese, 2 equa_leaves, 1 gnome_spice, 1 dwellberries', ''],
        ['rs:chocolate_bomb', 42, 190, '4 chocolate_bar, 1 equa_leaves', '2 pot_of_cream, 1 chocolate_dust'],
    ])('%s at level %d for %d', (key, level, experience, goesIn, completes) => {
        const { dish } = DISHES.find(each => each.dish.dish === key)!;
        const told = (items: { item: string; amount: number }[]) =>
            items.map(({ item, amount }) => `${amount} ${item.slice(3)}`).join(', ');
        expect([dish.level, dish.experience, told(dish.ingredients), told(dish.garnish ?? [])]).toEqual([
            level,
            experience,
            goesIn,
            completes,
        ]);
    });

    it('come out of the oven as what is garnished, or done, with the mould back, and all of the XP between them', () => {
        for (const { kind, dish } of DISHES) {
            const baked = foods[dish.halfMade];
            expect([dish.dish, baked.cooked, baked.also, baked.needsRoom]).toEqual([dish.dish, dish.baked ?? dish.dish, kind.mould, true]);
            expect(foods[kind.raw].cooked).toBe(kind.halfBaked);
            expect(foods[kind.raw].experience).toBe(HALF_BAKING_XP);
            const left = dish.experience - HALF_BAKING_XP - kind.experience;
            expect([dish.dish, baked.experience]).toEqual([dish.dish, dish.baked ? 0 : left]);
        }
    });

    it('are of items there are, each under a picture of its own', () => {
        for (const { kind, dish } of DISHES) {
            const { halfMade, baked, garnish, picture, black, ingredients } = dish;
            const items = [
                ...[kind.mould, kind.raw, kind.halfBaked, dish.dish, halfMade, baked, picture, black, SPICE],
                ...ingredients.flatMap(({ item, black: missing }) => [item, missing]),
                ...(garnish ?? []).map(({ item }) => item),
            ];
            expect(items.filter(key => key !== undefined && !known.has(key))).toEqual([]);
        }
        for (const { dishes } of KINDS) {
            const pictures = dishes.flatMap(({ button, ingredients }) => [button, ...ingredients.map(({ picture }) => picture)]);
            expect(new Set(pictures).size).toBe(pictures.length);
        }
        expect(new Set(DISHES.map(({ dish }) => dish.halfMade)).size).toBe(13);
    });
});
