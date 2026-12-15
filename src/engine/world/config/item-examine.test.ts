const items: Record<number, { key: string; examine?: string }> = {
    1205: { key: 'rs:bronze_dagger', examine: 'Config text for the dagger.' },
    1: { key: 'rs:toolkit', examine: 'Config text the yaml lacks.' },
    30000: { key: 'dq:test/cup', examine: "The quest's own text." },
};
const yaml: Record<number, string> = { 1205: 'Short but pointy.', 30000: 'Text for the bowl it was cloned from.' };

jest.mock('@engine/config/config-handler', () => ({
    findItem: (id: number) => items[id] ?? null,
    dynamicItems: { isDeclared: (key: string) => key.startsWith('dq:') },
}));
jest.mock('@engine/world', () => ({ activeWorld: { examine: { getItem: (id: number) => yaml[id] ?? null } } }));

import { examineItem } from './item-examine';

describe('examining an item', () => {
    it("gives a quest item's own text, never its clone's", () => {
        expect(examineItem(30000)).toBe("The quest's own text.");
    });

    it('gives the yaml text for a static item that has one, as before', () => {
        expect(examineItem(1205)).toBe('Short but pointy.');
    });

    it("gives the config's text for an item the yaml lacks", () => {
        expect(examineItem(1)).toBe('Config text the yaml lacks.');
        expect(examineItem(999)).toBeNull();
    });
});
