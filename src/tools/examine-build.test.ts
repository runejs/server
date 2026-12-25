import { type Candidates, cameLater, chooseExamine, plainWikiText, renamed, spelledOut } from './examine-build';
import { examineOf2006 } from './examine-wiki';
import { laterThan2006, wordsOf } from './examine-words';

/**
 * How the examine generator chooses: Jagex's own text of May 2006, 2004scape's where the id still names the same thing, the
 * wiki of 2006, then today's wiki by id and by name when it is unambiguous and names nothing later; nothing otherwise.
 */
describe('choosing an examine', () => {
    const wiki = (page: string, ids: number[], examine: string, release: string | null = '4 January 2001') => ({
        page,
        ids,
        examine,
        release,
    });
    const choose = (id: number, name: string, candidates: Partial<Candidates>, isLater?: (text: string) => boolean) =>
        chooseExamine(id, name, { jagexByName: [], wikiById: [], wikiByName: [], ...candidates }, isLater);
    const older = { name: 'Goblin', desc: 'A 2004 goblin.' };

    it("takes Jagex's text of May 2006 before any other", () => {
        const rows = [wiki('Goblin', [100], 'A later goblin.')];
        const chosen = choose(100, 'Goblin', { jagex: 'An ugly green creature.', older, wikiById: rows, wikiByName: rows });
        expect([chosen?.examine, chosen?.source]).toEqual(['An ugly green creature.', '377']);
    });

    it("takes 2004scape's words when its name is the cache's, and not for an id whose name has moved on", () => {
        expect(choose(100, 'Goblin', { older })?.source).toBe('2004scape');
        expect(choose(70, 'Turael', { older: { name: 'Mummy', desc: 'An ancient wrapped body.' } })).toBeNull();
    });

    it("takes the wiki of 2006 before today's, unless Jagex had other words for things of the name", () => {
        const wikiByName = [wiki('Mogre', [1], 'A later mogre.')];
        expect(choose(5, 'Mogre', { wiki2006: 'An angry ogre.', wikiByName })?.source).toBe('wiki 2006');
        expect(choose(5, 'Mogre', { wiki2006: 'an angry Ogre', jagexByName: ['A wet ogre.', 'An angry ogre.'] })?.examine).toBe(
            'An angry ogre.',
        );
        expect(choose(5, 'Mogre', { wiki2006: 'An angry ogre.', jagexByName: ['A wet ogre.'] })).toBeNull();
    });

    it('takes the wiki by id only where the page names the same thing', () => {
        const wikiById = [wiki('Turael', [70], 'Slayer master.')];
        expect(choose(70, 'Turael', { wikiById })?.examine).toBe('Slayer master.');
        expect(choose(70, 'Mummy', { wikiById })).toBeNull();
    });

    it("matches a wiki's thing by its infobox's own name, and with its qualifier", () => {
        const rows = [
            { ...wiki("Dharok's helm", [4880], 'A helm.'), name: "Dharok's helm 100" },
            wiki('Silver bolts (p)', [9292], 'Poisoned.'),
        ];
        expect(choose(4880, "Dharok's helm 100", { wikiById: [rows[0]] })?.examine).toBe('A helm.');
        expect(choose(9292, 'Silver bolts(p)', { wikiById: [rows[1]] })?.examine).toBe('Poisoned.');
    });

    it("spells out the cache's shortened names", () => {
        const names = ["Bronze c'bow (u)", 'Addy bolts (p)', "Br'ze dagger(p++)", 'Teak mw', 'Oak fdb', 'A red circle', 'Dragon bolts (e)'];
        expect(names.map(spelledOut)).toEqual([
            'bronze crossbow (u)',
            'adamant bolts (p)',
            'bronze dagger(p++)',
            'teak magic wardrobe',
            'oak fancy dress box',
            'red circle',
            'dragonstone bolts (e)',
        ]);
        expect(choose(9174, "Bronze c'bow", { wikiById: [wiki('Bronze crossbow', [9174], 'A bronze crossbow.')] })?.examine).toBe(
            'A bronze crossbow.',
        );
    });

    it("goes by an item's id where the wiki calls it something else, unless the text does too", () => {
        expect(renamed('Enchant ruby', 'Enchant ruby or topaz', 'A tablet containing a magic spell.')).toBe(true);
        expect(renamed('Training sword', 'Training shortsword', 'A basic training shortsword.')).toBe(false);
        expect(renamed('Olive stuffer', 'Abyssal whip', 'A weapon from the abyss.')).toBe(false);
        const tablet = {
            wikiById: [wiki('Enchant ruby or topaz', [8018], 'A tablet containing a magic spell.')],
            wikiByName: [],
            jagexByName: [],
        };
        expect(chooseExamine(8018, 'Enchant ruby', tablet, undefined, true)?.source).toBe('wiki');
        expect(chooseExamine(8018, 'Enchant ruby', tablet)).toBeNull();
    });

    it('takes a text by its id and name whatever day OSRS gives the thing: it is in our cache', () => {
        const ghostBuster = wiki('Ghost buster 500', [9907], 'A Ghost Buster 500 loaded with a red destabiliser.', '24 October 2013');
        expect(choose(9907, 'Ghost buster 500', { wikiById: [ghostBuster] })?.source).toBe('wiki');
        expect(choose(9907, 'Ghost buster 500', { wikiByName: [ghostBuster] })).toBeNull();
    });

    it('takes the wiki by name only when every page of that name agrees', () => {
        const guards = (one: string, other: string) => [wiki('Guard (Varrock)', [1], one), wiki('Guard (Falador)', [2], other)];
        expect(choose(5, 'Guard', { wikiByName: guards('Keeps the peace.', 'Keeps the peace.') })?.examine).toBe('Keeps the peace.');
        expect(choose(5, 'Guard', { wikiByName: guards('Keeps the peace.', 'Stern.') })).toBeNull();
    });

    it('takes nothing from a page of something that came after our cache, or that names such a thing', () => {
        const table = (release: string | null) => [wiki('Large table', [1], 'A sturdy table.', release)];
        expect(['31 October 2006', '6 November 2006', null].map(release => cameLater(table(release)[0]))).toEqual([false, true, false]);
        expect(
            choose(5, 'Large table', { wikiByName: [...table('7 January 2016'), wiki('Large table', [2], 'A big one.')] })?.examine,
        ).toBe('A big one.');
        expect(choose(5, 'Large table', { wikiByName: table('7 January 2016') })).toBeNull();
        expect(choose(5, 'Large table', { wikiByName: table('4 January 2001') }, text => text.includes('sturdy'))).toBeNull();
    });

    it('unwraps wiki markup and refuses lists and templates', () => {
        expect(plainWikiText("A [[goblin|green]] ''thing'' &amp; more.")).toBe('A green thing & more.');
        expect(plainWikiText('&bull;One.&bull;Two.')).toBeNull();
        expect(plainWikiText('* One.\n* (Carrying a player:) Two.')).toBeNull();
        expect(plainWikiText('{{Examine}}')).toBeNull();
        expect(plainWikiText(`"''Small,<br/>and mean.''"`)).toBe('Small, and mean.');
        expect(plainWikiText('}}')).toBeNull();
        expect(plainWikiText('hmm,<sup class="noprint">&#91;<span title="x">sic</span>&#93;</sup> a pipe.')).toBe('hmm, a pipe.');
        expect(plainWikiText('(Unlit) You can light a fire here.  (Lit) A fire burns.')).toBeNull();
        expect(plainWikiText('Throne Room: Build devices here. Oubliette: Build things here.')).toBeNull();
        expect(plainWikiText('The note says: Buy one.')).toBe('The note says: Buy one.');
        expect(plainWikiText('A key to a door (Used in a quest).')).toBe('A key to a door.');
        expect(plainWikiText('Quite a small key. (Used in a quest)')).toBe('Quite a small key.');
    });

    it('reads the one examine an infobox of 2006 has', () => {
        expect(examineOf2006('{{Infobox Monster\n|name = Mogre\n| examine = An angry ogre.\n|level = 60\n}}')).toBe('An angry ogre.');
        expect(examineOf2006('|examine =\n')).toBeNull();
        expect(examineOf2006('|examine = One.\n|examine = Two.')).toBeNull();
    });
});

describe('a text from after 2006', () => {
    const known = wordsOf(["The King's sword", 'A table where the leaders meet.', 'Yew bow', 'The dark one.']);
    const isLater = laterThan2006(known, ['Twisted bow', 'Dark yew bow', 'Vine']);

    it('names a place or person the game of 2006 has no word for', () => {
        expect(isLater('A table where the leaders of Great Kourend meet.')).toBe(true);
        expect(isLater("A table where the King's leaders meet.")).toBe(false);
        expect(isLater("Sturdy. They'll dance on it!")).toBe(false);
    });

    it('or a thing that came later, by its whole name', () => {
        expect(isLater('A sword for a twisted bow.')).toBe(true);
        expect(isLater('A yew bow in a dark vine.')).toBe(false);
        expect(isLater('Like a pile of memes.')).toBe(true);
        expect(isLater('A bow for the Kings.')).toBe(false);
        expect([isLater('A crate of AMCE Ropes.'), isLater('A crate of AMCE Ropes.', true)]).toEqual([true, false]);
        expect([isLater('For a Twisted Bow.', true), isLater('Like memes.', true)]).toEqual([true, true]);
        // Not by a later thing's name that the time's own texts have
        expect(laterThan2006(known, ['Magic shield'], ['A magic shield.'])('A magic shield.')).toBe(false);
        expect(laterThan2006(known, ['Magic shield'])('A magic shield.')).toBe(true);
    });
});
