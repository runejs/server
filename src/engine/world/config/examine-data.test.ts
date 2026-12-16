import { readFileSync } from 'fs';

// NPCs and items are looked up by the key their id has: here, the committed registry's, or a numbering of a test's own.
const mockNpcKeys: Record<number, string> = Object.fromEntries(
    Object.entries(JSON.parse(readFileSync('data/config/npc-registry.json', 'utf8')).ids as Record<string, number>).map(([key, id]) => [
        id,
        key,
    ]),
);
jest.mock('@engine/config/config-handler', () => ({
    get npcIdMap() {
        return mockNpcKeys;
    },
    findItem: () => null,
}));

import { ExamineCache } from './examine-data';

/**
 * The examine text the server answers with, from the generated files (`npm run examine:build`): known ids give
 * 2004scape's words.
 */
describe('examine data', () => {
    const examine = new ExamineCache();

    it("gives an NPC 2004scape's words", () => {
        expect(examine.getNpc(0)).toBe('Servant of the Duke of Lumbridge.');
        expect(examine.getNpc(100)).toBe('An ugly green creature.');
    });

    it("gives an object 2004scape's words", () => {
        expect(examine.getObject(1276)).toBe('One of the most common trees in RuneScape.');
        expect(examine.getObject(3)).toBe('The door is closed.');
    });

    it('follows the key, not the number: an NPC numbered otherwise still says what it is', () => {
        const [goblin, seventh] = [mockNpcKeys[100], mockNpcKeys[7]];
        mockNpcKeys[7] = goblin;
        delete mockNpcKeys[100];
        try {
            expect(examine.getNpc(7)).toBe('An ugly green creature.');
            expect(examine.getNpc(100)).toBeNull();
        } finally {
            mockNpcKeys[100] = goblin;
            mockNpcKeys[7] = seventh;
        }
    });

    it('has nothing for an id with no examine', () => {
        expect(examine.getNpc(-1)).toBeNull();
        expect(examine.getObject(-1)).toBeNull();
    });
});
