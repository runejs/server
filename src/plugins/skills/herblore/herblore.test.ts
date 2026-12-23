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
});
