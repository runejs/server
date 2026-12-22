const items: Record<number, { key: string; name?: string; examine?: string; bankNoteTemplate?: number }> = {
    1205: { key: 'rs:bronze_dagger', examine: 'Config text for the dagger.' },
    1: { key: 'rs:toolkit', examine: 'Config text the yaml lacks.' },
    2: { key: 'rs:cannonball' },
    1512: { key: 'rs:logs:noted', name: 'Logs', examine: 'A number of wooden logs.', bankNoteTemplate: 799 },
    1945: { key: 'rs:egg:noted', name: 'Egg', bankNoteTemplate: 799 },
    30000: { key: 'dq:test/cup', examine: "The quest's own text." },
};
const yaml: Record<number, string> = {
    1205: 'Short but pointy.',
    2: 'Only the yaml knows this one.',
    30000: 'Text for the bowl it was cloned from.',
};

jest.mock('@engine/config/config-handler', () => ({
    findItem: (id: number) => items[id] ?? null,
}));
jest.mock('@engine/world', () => ({ activeWorld: { examine: { getItem: (id: number) => yaml[id] ?? null } } }));

import { examineItem, examineItemLines } from './item-examine';

describe('examining an item', () => {
    it("gives a quest item's own text, never its clone's", () => {
        expect(examineItem(30000)).toBe("The quest's own text.");
    });

    it("gives a static item's config text over the yaml's", () => {
        expect(examineItem(1205)).toBe('Config text for the dagger.');
    });

    it('gives the yaml text for an item whose config has none', () => {
        expect(examineItem(2)).toBe('Only the yaml knows this one.');
    });

    it("gives the config's text for an item the yaml lacks", () => {
        expect(examineItem(1)).toBe('Config text the yaml lacks.');
        expect(examineItem(999)).toBeNull();
    });

    it('has a bank note say what it is for, not what the item says', () => {
        expect(examineItem(1512)).toBe('Swap this note at any bank for the equivalent item');
        expect(examineItem(1945)).toBe('Swap this note at any bank for the equivalent item');
    });

    it("tells an admin the item's key on a line of its own, and nobody else", () => {
        expect(examineItemLines(1205, true)).toEqual(['Config text for the dagger.', 'Item: rs:bronze_dagger']);
        expect(examineItemLines(30000, true)).toEqual(["The quest's own text.", 'Item: dq:test/cup']);
        expect(examineItemLines(1205, false)).toEqual(['Config text for the dagger.']);
        expect(examineItemLines(99999, true)).toEqual([]);
    });
});
