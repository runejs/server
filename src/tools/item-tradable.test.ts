import { tradableBy, withTradable } from './item-tradable';

describe('whether an item can be traded, by its sources', () => {
    const unnoted = { noted: false, stackable: false, refused377: false };

    it("is the cache's note first, then the wiki, then Lost City, then the want of a note", () => {
        expect(tradableBy({ ...unnoted, noted: true })).toEqual({ tradable: true, because: 'note' });
        expect(tradableBy({ ...unnoted, wiki: true, refused377: true })).toEqual({ tradable: true, because: 'wiki' });
        expect(tradableBy({ ...unnoted, stackable: true, refused377: true })).toEqual({ tradable: false, because: '377' });
        expect(tradableBy(unnoted)).toEqual({ tradable: false, because: 'no note' });
    });

    it('is left open where the note and the wiki disagree, or nobody knows', () => {
        expect(tradableBy({ ...unnoted, noted: true, wiki: false })).toBeNull();
        expect(tradableBy({ ...unnoted, stackable: true })).toBeNull();
    });

    it('is written beside the examine, or over what stood there', () => {
        expect(Object.keys(withTradable({ examine: 'A key.', weight: 1 }, false))).toEqual(['examine', 'tradable', 'weight']);
        expect(Object.keys(withTradable({ suffix: 'half', weight: 1 }, false))).toEqual(['suffix', 'tradable', 'weight']);
        expect(withTradable({ tradable: true, weight: 1 }, false)).toEqual({ tradable: false, weight: 1 });
    });
});
