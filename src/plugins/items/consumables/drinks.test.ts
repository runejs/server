import { readFileSync } from 'fs';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';

const config = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../../../data/config', file), 'utf8'));

/** Drinks nothing here answers, since nothing in the game gives them yet, but the two others answer. */
const WAITING = [
    // Quests' own
    'rs:asgoldian_ale',
    'rs:braindeath_rum',
    'rs:bravery_potion',
    'rs:dirty_blast',
    'rs:kelda_stout',
    'rs:rum',
    'rs:rum:8941',
    // Answered elsewhere: the oil, which nobody will drink, and Romeo and Juliet's
    'rs:blamish_oil',
    'rs:cadava_potion',
    // The cache's second set of cocktails, and its bottle of wine
    'rs:blurberry_special:9520',
    'rs:bottle_of_wine',
    'rs:choc_saturday:9518',
    'rs:drunk_dragon:9516',
    'rs:fruit_blast:9514',
    'rs:pineapple_punch:9512',
    'rs:short_green_guy:9510',
    'rs:wizard_blizzard:9508',
    // Stankers gives the chalice, once he talks; the cup on display comes with the world's items on the ground
    'rs:cup_of_tea',
    'rs:poison_chalice',
].sort();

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
            'Bowl',
            'Bucket',
            'Cocktail glass',
            'Empty cup',
            'Jug',
            'Tankard',
        ]);
    });

    it('are every drink a player can get: what is left waits for the system or the quest that gives it', () => {
        const potions = new Set(
            Object.values(config('potions.json') as Record<string, { doses?: string[] }>).flatMap(potion => potion.doses ?? []),
        );
        const known = new Set(drinks.map(([key]) => key));
        // A calquat keg's (brewing), the mature ones, a potion's doses and a house's own are told by their names
        const waiting = /_m?[1-4]$|:77\d\d$|:42\d\d$|^rs:(chef_s_delight|greenmans_ale)$/;
        const left = Object.entries(ids)
            .filter(([key, id]) => (itemStore.getItem(id)?.widgetOptions ?? []).includes('Drink') && !known.has(key))
            .filter(([key]) => !potions.has(key) && !waiting.test(key))
            .map(([key]) => key);
        expect(left.sort()).toEqual(WAITING);
    });

    it('are not potions as well, nor foods', () => {
        const potions = Object.values(config('potions.json') as Record<string, { doses?: number[] }>).flatMap(potion => potion.doses ?? []);
        expect(drinks.filter(([key]) => potions.includes(ids[key]))).toEqual([]);
    });

    it("are brewed ales, mature ones and the longhall's too, with the effects of 2006 and 2007", () => {
        const effects = Object.fromEntries(drinks.map(([key, { boost, heal }]) => [key, [boost, heal]]));
        expect(effects).toMatchObject({
            'rs:slayers_respite': [[['slayer', 1, 0]], [['hitpoints', 1, 0]]],
            'rs:slayer_s_respite_m': [[['slayer', 2, 0]], [['hitpoints', 1, 0]]],
            'rs:cider': [[['farming', 1, 0]], [['hitpoints', 2, 0]]],
            'rs:beer:3803': [[['strength', 2, 4]], [['hitpoints', 4, 0]]],
            'rs:keg_of_beer:3801': [[['strength', 2, 10]], [['hitpoints', 15, 0]]],
        });
    });
});
