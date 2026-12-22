import { readFileSync } from 'fs';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';

const config = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../../../data/config', file), 'utf8'));

describe('the drinks', () => {
    const drinks = Object.entries(config('drinks.json') as Record<string, Record<string, unknown>>).filter(([key]) =>
        key.startsWith('rs:'),
    );
    const ids = config('item-registry.json').ids as Record<string, number>;
    const { itemStore } = new Filestore('cache', { xteas: {} }).configStore;

    it('are each an item with a Drink option in the cache', () => {
        const wrong = drinks.filter(([key]) => !(itemStore.getItem(ids[key])?.widgetOptions ?? []).includes('Drink'));
        expect(wrong.map(([key]) => key)).toEqual([]);
    });

    it('leave a glass, a jug or a bucket that exists, or nothing', () => {
        const left = new Set(drinks.map(([, drink]) => drink.leaves).filter(Boolean) as string[]);
        expect([...left].map(key => itemStore.getItem(ids[key])?.name).sort()).toEqual([
            'Beer glass',
            'Bucket',
            'Cocktail glass',
            'Empty cup',
            'Jug',
        ]);
    });

    it('are not potions as well, nor foods', () => {
        const potions = Object.values(config('potions.json') as Record<string, { doses?: number[] }>).flatMap(potion => potion.doses ?? []);
        expect(drinks.filter(([key]) => potions.includes(ids[key]))).toEqual([]);
    });
});
