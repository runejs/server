import { randomBetween } from '@engine/util/rng';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import * as items from '../../../../data/config/item-registry.json';
import { drawCatch, everyCatch } from './fish';
import { callOf } from './murphy-calls';
import { NETS, PLANKS, TO_FLOODED, Thing } from './places';
import { mostLeaks } from './trip';

jest.mock('@engine/util/rng', () => ({ randomBetween: jest.fn() }));
jest.mock('@engine/config/config-handler', () => ({ widgets: {}, findItem: () => null }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));
const mockConfig: { fishingTrawlerMostLeaks?: number } = {};
jest.mock('@server/game/game-server', () => ({
    get serverConfig() {
        return mockConfig;
    },
}));

/** Every die as this fraction of its range. */
const dice = (...at: number[]): void => {
    const rolls = [...at];
    jest.mocked(randomBetween).mockImplementation((least, most) => {
        const roll = rolls.length > 1 ? rolls.shift()! : rolls[0];
        return least + Math.min(most - least, Math.floor(roll * (most - least + 1)));
    });
};

describe('the Fishing Trawler', () => {
    it('has its planks and nets in the cache, in the dry boat and in the flooded one', async () => {
        const store = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        const has = (objectId: number, x: number, y: number, level: number): boolean =>
            store.regionStore
                .getLandscapeFile(x >> 6, y >> 6)!
                .landscapeObjects.some(each => each.objectId === objectId && each.x === x && each.y === y && each.level === level);
        const missing = [0, TO_FLOODED].flatMap(boat => [
            ...PLANKS.filter(({ x, y }) => !has(Thing.plank, x + boat, y, 0)),
            ...NETS.filter(({ x, y }, half) => !has(Thing.nets[half], x + boat, y, 1)),
        ]);
        expect(missing).toEqual([]);
        expect(PLANKS).toHaveLength(16);
    });

    it('leaks more with a larger crew, and no more than the server lets it', () => {
        delete mockConfig.fishingTrawlerMostLeaks;
        expect([1, 2, 3, 10].map(mostLeaks)).toEqual([4, 7, 9, 9]);
        mockConfig.fishingTrawlerMostLeaks = 2;
        expect([1, 2, 3].map(mostLeaks)).toEqual([2, 2, 2]);
    });

    it('brings up only things there are, with the experience of the table of October 2006', () => {
        const known = items.ids as Record<string, number>;
        expect(everyCatch.filter(({ item }) => known[item] === undefined)).toEqual([]);
        const experience = Object.fromEntries(everyCatch.map(each => [each.item.replace('rs:', ''), each.experience]));
        expect(experience).toMatchObject({
            raw_manta_ray: 46,
            raw_sea_turtle: 38,
            raw_shark: 44,
            raw_swordfish: 40,
            raw_lobster: 36,
            raw_tuna: 32,
        });
        expect([experience.oyster, experience.old_boot]).toEqual([34, 5]);
    });

    it('gives nobody a fish above their level, and junk to whom the first roll goes against', () => {
        dice(0);
        expect([15, 16, 30, 40, 50, 76, 79, 81].map(level => drawCatch(level).item)).toEqual([
            'rs:raw_anchovies',
            'rs:oyster',
            'rs:raw_tuna',
            'rs:raw_lobster',
            'rs:raw_swordfish',
            'rs:raw_shark',
            'rs:raw_sea_turtle',
            'rs:raw_manta_ray',
        ]);
        dice(0.9999, 0);
        expect(drawCatch(99).item).toBe('rs:broken_arrow');
    });

    it('has Murphy call the minutes, and else what the boat wants most', () => {
        const boat = { water: 0, fish: 0, ripped: false, minutesLeft: 9 };
        expect([callOf(boat, true), callOf({ ...boat, minutesLeft: 1 }, true)]).toEqual(['9 minutes left!', '1 minute left!']);
        dice(0.9999);
        expect(callOf(boat, false)).toBeUndefined();
        dice(0);
        expect(callOf({ ...boat, water: 50, ripped: true }, false)).toBe('Arrh! Check that net!');
        expect([0, 19, 20, 30, 80].map(water => callOf({ ...boat, water }, false))).toEqual([
            "Let's get this net full with fishies!",
            "Let's get this net full with fishies!",
            'The water is coming in matey!',
            "It's a fierce sea today traveller.",
            'Noooooo!',
        ]);
    });
});
