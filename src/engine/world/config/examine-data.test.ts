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

    it('has nothing for an id with no examine', () => {
        expect(examine.getNpc(-1)).toBeNull();
        expect(examine.getObject(-1)).toBeNull();
    });
});
