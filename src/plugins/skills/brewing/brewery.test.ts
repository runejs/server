import { gameId } from '@engine/config/item-keys';
import { drinks } from '@plugins/items/consumables/drinks.plugin';
import { type Farm, hasten } from '@plugins/skills/farming/farm';
import { Filestore } from '@runejs/filestore';
import { CIDER, breweries, breweryAt, brews, brewsOn, draws, ferments, looksOfBarrel, looksOfVat, runsOut } from './brewery';

const MINUTE = 60_000;
const NOON = Date.UTC(2026, 11, 25, 12);
const [{ vat: VAT }] = breweries;
const ORDINARY = () => 0.5;
const farm = (): Farm => ({ early: 0, patches: {} });
/** A farm with this brew just begun. */
const brewing = (brew: number): Farm => {
    const mine = farm();
    breweryAt(mine, VAT).vat = { step: 'hops', brew };
    ferments(mine, VAT, NOON);
    return mine;
};

describe('the breweries', () => {
    const { objectStore, itemStore } = new Filestore('cache', { xteas: {} }).configStore;
    const objectOf = (key: string) => objectStore.getObject(Number(key.split('/')[1]))!;
    const lookAt = (key: string, value: number) => objectStore.getObject(objectOf(key).configChangeDest![value]);

    it('hang on their own varbits, two each', () => {
        for (const { vat, vatVarbit, barrel, barrelVarbit, valve } of breweries) {
            expect([objectOf(vat).varbitId, objectOf(barrel).varbitId]).toEqual([vatVarbit, barrelVarbit]);
            expect(objectOf(valve).options).toContain('Turn');
        }
    });

    it.each(brews.map((brew, index) => [brew.called, index] as const))(
        'have every look of %s, in the vat and in the barrel',
        (called, brew) => {
            const looks = [
                { step: 'hops' as const, brew },
                ...[0, 1, 2].map(stages => ({ step: 'brewing' as const, brew, stages })),
                { step: 'done' as const, brew },
                { step: 'done' as const, brew, mature: true as const },
                { step: 'bad' as const, brew },
            ].map(looksOfVat);
            // It looks as it did until the first stage is over
            expect(new Set(looks).size).toBe(looks.length - 1);
            expect(looks.filter(value => lookAt(VAT, value)?.name !== 'Fermenting Vat')).toEqual([]);
            for (const mature of [undefined, true] as const) {
                for (let left = 1; left <= 8; left++) {
                    const shown = lookAt(breweries[0].barrel, looksOfBarrel({ holds: 'ale', brew, mature, left }))!;
                    expect(shown.name!.toLowerCase().replace(/'s\b|s\b/g, '')).toBe(
                        `${mature ? 'mature ' : ''}${called.toLowerCase().replace(/'s\b|s\b/g, '')}`,
                    );
                    expect(shown.options).toContain('Level');
                }
            }
        },
    );

    it('have a barrel that is drained of what is bad or unfinished', () => {
        const drained = [
            { holds: 'bad' as const, brew: 0, left: 8 },
            { holds: 'bad' as const, brew: CIDER, left: 8 },
            { holds: 'unfinished' as const, brew: 0, left: 8 },
        ].map(looksOfBarrel);
        expect(new Set(drained).size).toBe(3);
        expect(drained.filter(value => !lookAt(breweries[0].barrel, value)?.options?.includes('Drain'))).toEqual([]);
        expect(lookAt(breweries[0].barrel, looksOfBarrel(undefined))!.options?.filter(Boolean) ?? []).toEqual([]);
    });

    it('give drinks that can be drunk, every pint of a keg among them', () => {
        expect(Object.keys(drinks).filter(key => !(gameId(key) > 0))).toEqual([]);
        const pints = brews.flatMap(({ glass, keg }) => [...glass, ...keg.flatMap(key => [1, 2, 3, 4].map(left => `${key}${left}`))]);
        expect(pints.filter(key => drinks[key]?.heal === undefined)).toEqual([]);
        expect(drinks['rs:cider_1'].leaves).toBe('rs:calquat_keg');
    });

    it('are of real things, by the glass and by the keg', () => {
        for (const { ingredient, glass, keg } of brews) {
            const keys = [ingredient, ...glass, ...keg.flatMap(key => [1, 2, 3, 4].map(pints => `${key}${pints}`))];
            expect(keys.filter(key => !(gameId(key) > 0))).toEqual([]);
            expect(keg.map(key => itemStore.getItem(gameId(`${key}4`))!.widgetOptions![0])).toEqual(['Drink', 'Drink']);
        }
    });
});

describe('a brew', () => {
    it('is ready after three stages of the farm’s clock, whoever is there', () => {
        const mine = brewing(1);
        // Noon is not on the clock's hour: the first stage is a short one
        const { due } = breweryAt(mine, VAT).vat!;
        expect(due! - NOON).toBeLessThanOrEqual(640 * MINUTE);
        expect(brewsOn(mine, due! + 639 * MINUTE, ORDINARY)).toEqual([VAT]);
        expect(breweryAt(mine, VAT).vat).toMatchObject({ step: 'brewing', stages: 1 });
        brewsOn(mine, due! + 1280 * MINUTE, ORDINARY);
        expect(breweryAt(mine, VAT).vat).toEqual({ step: 'done', brew: 1 });
        expect(brewsOn(mine, due! + 99_999 * MINUTE, ORDINARY)).toEqual([]);
    });

    it('goes bad 16 times of 128, and is mature 6 times', () => {
        const ends = Array.from({ length: 128 }, (_, rolled) => {
            const mine = brewing(0);
            brewsOn(mine, NOON + 5000 * MINUTE, () => rolled / 128);
            const { step, mature } = breweryAt(mine, VAT).vat!;
            return mature ? 'mature' : step;
        });
        expect([ends.filter(end => end === 'bad').length, ends.filter(end => end === 'mature').length]).toEqual([16, 6]);
    });

    it("is mature every second time with 'the stuff' in it", () => {
        const ends = Array.from({ length: 128 }, (_, rolled) => {
            const mine = farm();
            breweryAt(mine, VAT).vat = { step: 'hops', brew: 0, hasStuff: true };
            ferments(mine, VAT, NOON);
            brewsOn(mine, NOON + 5000 * MINUTE, () => rolled / 128);
            return breweryAt(mine, VAT).vat!;
        });
        expect(ends.filter(({ mature }) => mature)).toHaveLength(64);
        expect(ends.filter(({ hasStuff }) => hasStuff)).toEqual([]);
    });

    it('is lost when the valve is turned too soon, and drawn to the last pint when it is not', () => {
        const early = brewing(2);
        expect(runsOut(early, VAT)).toMatchObject({ holds: 'unfinished' });
        expect(breweryAt(early, VAT).vat).toBeUndefined();

        const mine = brewing(2);
        hasten(mine, 5000);
        brewsOn(mine, NOON, ORDINARY);
        expect(runsOut(mine, VAT)).toMatchObject({ holds: 'ale', brew: 2, left: 8 });
        draws(mine, VAT, 4);
        draws(mine, VAT, 1);
        expect(breweryAt(mine, VAT).barrel!.left).toBe(3);
        draws(mine, VAT, 3);
        expect(breweryAt(mine, VAT).barrel).toBeUndefined();
    });
});
