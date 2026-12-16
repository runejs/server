import { chooseExamine, plainWikiText } from './examine-build';

/**
 * How the examine generator chooses: 2004scape where the id still names the same thing, then the wiki by id, then
 * the wiki by name when it is unambiguous, and nothing otherwise.
 */
describe('choosing an examine', () => {
    const wiki = (page: string, ids: number[], examine: string) => ({ page, ids, examine });

    it("takes 2004scape's words when its name is the cache's", () => {
        expect(chooseExamine(100, 'Goblin', { name: 'Goblin', desc: 'An ugly green creature.' }, [], [])?.source).toBe('2004scape');
    });

    it('does not trust 2004scape for an id whose name has moved on', () => {
        const chosen = chooseExamine(70, 'Turael', { name: 'Mummy', desc: 'An ancient wrapped body.' }, [], []);
        expect(chosen).toBeNull();
    });

    it('takes the wiki by id only where the page names the same thing', () => {
        const rows = [wiki('Turael', [70], 'Slayer master.')];
        expect(chooseExamine(70, 'Turael', undefined, rows, [])?.examine).toBe('Slayer master.');
        expect(chooseExamine(70, 'Mummy', undefined, rows, [])).toBeNull();
    });

    it('takes the wiki by name only when every page of that name agrees', () => {
        expect(
            chooseExamine(
                5,
                'Guard',
                undefined,
                [],
                [wiki('Guard (Varrock)', [1], 'Keeps the peace.'), wiki('Guard (Falador)', [2], 'Keeps the peace.')],
            )?.examine,
        ).toBe('Keeps the peace.');
        expect(
            chooseExamine(
                5,
                'Guard',
                undefined,
                [],
                [wiki('Guard (Varrock)', [1], 'Keeps the peace.'), wiki('Guard (Falador)', [2], 'Stern.')],
            ),
        ).toBeNull();
    });

    it('unwraps wiki markup and refuses lists and templates', () => {
        expect(plainWikiText("A [[goblin|green]] ''thing'' &amp; more.")).toBe('A green thing & more.');
        expect(plainWikiText('&bull;One.&bull;Two.')).toBeNull();
        expect(plainWikiText('{{Examine}}')).toBeNull();
    });
});
