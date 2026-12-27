import { readFileSync } from 'fs';
import { gameId } from '@engine/config/item-keys';
import * as herblore from '../../../../data/config/herblore.json';
import * as potions from '../../../../data/config/potions.json';

describe('what the herblore data names', () => {
    const { ids } = JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')) as { ids: Record<string, number> };

    it('are items the game has', () => {
        const named = [...herblore.brews, ...herblore.grind].flatMap(row =>
            Object.values(row).filter(value => String(value).startsWith('rs:')),
        );
        expect([...new Set(named)].filter(key => ids[String(key)] === undefined)).toEqual([]);
    });

    it('a combat potion comes of a harralander and goat horn dust, three doses (18 October 2006)', () => {
        const harralander = herblore.brews.find(brew => brew.ingredient === 'rs:harralander')!;
        const combat = herblore.brews.find(brew => brew.product === 'rs:combat_potion_3')!;
        expect(combat).toMatchObject({ ingredient: 'rs:goat_horn_dust', solvent: harralander.product, level: 36, xp: 84 });
        expect(potions['rs:combat_potion'].doses[1]).toBe(gameId(combat.product));
        expect(herblore.grind.find(row => row.product === 'rs:goat_horn_dust')!.item).toBe('rs:desert_goat_horn');
    });

    it('the antidotes come of coconut milk, four doses each, and hold for nine minutes and twelve', () => {
        const made = ['rs:antidote_plus', 'rs:antidote_plus_plus'].map(potion => {
            const last = herblore.brews.find(brew => brew.product === `${potion}_4`)!;
            const first = herblore.brews.find(brew => brew.product === last.solvent)!;
            const { doses, cure_poison } = potions[potion as 'rs:antidote_plus'];
            expect(doses).toEqual([4, 3, 2, 1].map(left => gameId(`${potion}_${left}`)));
            // A turn of the poison is thirty ticks, eighteen seconds
            return [first.solvent, first.ingredient, last.ingredient, last.level, (cure_poison * 18) / 60];
        });
        expect(made).toEqual([
            ['rs:coconut_milk', 'rs:toadflax', 'rs:yew_roots', 68, 9],
            ['rs:coconut_milk', 'rs:irit_leaf', 'rs:magic_roots', 79, 12],
        ]);
    });
});
