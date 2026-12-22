import { Filestore } from '@runejs/filestore';
import { left, opens, search } from '../../../../data/config/furniture.json';

/**
 * Every crate, box, sack, bookcase and haystack the 435 cache lets a player search is in furniture.json: either in the
 * list of those that answer alike, or left to the content that gives it an answer of its own.
 */
describe('the furniture list', () => {
    const NAMES = ['crate', 'crates', 'boxes', 'sacks', 'bookcase', 'old bookshelf', 'haystack', 'hay bale', 'hay bales'];
    const searched = Object.values(search).flatMap(value => (typeof value === 'object' ? value.objects : []));
    const leftOut = left.flatMap(({ objects }) => objects);

    const cache = new Filestore('cache', { xteas: {} }).configStore.objectStore.decodeObjectStore();
    const byId = new Map(cache.map(object => [object?.gameId, object]));
    const optionsOf = (id: number): string[] => (byId.get(id)?.options ?? []).filter(Boolean).map(option => option.toLowerCase());

    it('has every one the cache has, once', () => {
        const all = cache
            .filter(object => object && NAMES.includes(object.name?.toLowerCase() ?? '') && optionsOf(object.gameId).join() === 'search')
            .map(object => object.gameId);
        expect(all.length).toBeGreaterThan(100);
        const listed = [...searched, ...leftOut];
        expect(all.filter(id => !listed.includes(id))).toEqual([]);
        expect(listed.filter((id, i) => listed.indexOf(id) !== i)).toEqual([]);
    });

    it('has only ones that can be searched', () => {
        expect(searched.filter(id => !optionsOf(id).includes('search'))).toEqual([]);
    });

    it('pairs what opens with what it opens as: the options say so', () => {
        const pairs = [...opens.chests, ...opens.drawers, ...opens.cupboards, ...opens.wardrobes, ...opens.coffins];
        expect(pairs.filter(({ closed }) => !optionsOf(closed).includes('open'))).toEqual([]);
        expect(pairs.filter(({ open }) => !optionsOf(open).some(option => option === 'shut' || option === 'close'))).toEqual([]);
    });

    it('has every cupboard that opens', () => {
        const all = cache
            .filter(object => object && /cupboard/i.test(object.name ?? '') && optionsOf(object.gameId).includes('open'))
            .map(object => object.gameId);
        expect(all.length).toBeGreaterThan(15);
        expect(all.filter(id => !opens.cupboards.some(({ closed }) => closed === id) && !leftOut.includes(id))).toEqual([]);
    });
});
