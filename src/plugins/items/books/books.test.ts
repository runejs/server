import { gameId } from '@engine/config/item-keys';
import { wrapText } from '@engine/util/strings';
import * as data from '../../../../data/config/books.json';
import * as recipeBooks from '../../../../data/config/gnome-recipe-books.json';
import { BOOK_FONT, LINE_WIDTH, layOut } from './book-reader';
import { type IndexedBook, layOutBook } from './indexed-book';

// The lines are measured in the 435 cache's own font
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const books = Object.entries(data).filter(([key]) => key.startsWith('rs:'));

describe("the books' texts", () => {
    it.each(books)('%s fits the pages, its colours closed on every line', (key, { title, pages }) => {
        expect(gameId(key)).toBeGreaterThan(0);
        expect(title).not.toBe('');
        const laidOut = layOut(pages, line => wrapText(line, LINE_WIDTH, BOOK_FONT));
        expect(laidOut.length).toBeGreaterThan(0);
        expect(laidOut.every(lines => lines.length <= 15)).toBe(true);
        const words = (text: string) => text.replace(/<[^<>]*>/g, '').replace(/[\s|]+/g, '');
        expect(words(laidOut.flat().join(''))).toBe(words(pages.join('')));
        // The client throws at a closing tag with none open
        for (const line of laidOut.flat()) {
            expect(line.indexOf('</col') === -1 || line.indexOf('<col=') < line.indexOf('</col')).toBe(true);
            expect([line, line.split('<col=').length]).toEqual([line, line.split('</col').length]);
        }
    });

    it('break the book of games where its pictures do', () => {
        const pages = layOut(data['rs:game_book'].pages, line => wrapText(line, LINE_WIDTH, BOOK_FONT));
        expect(pages.map(lines => [lines[0], lines[lines.length - 1]])).toEqual([
            ['HANGMAN', 'word at random. Players'],
            ['take turns to guess one', 'word wins.'],
            ['FAIRY TREASURE', 'mushroom house, the fairy'],
            ['will hide somewhere in the', 'place wins.'],
            ['MIMIC-THE-JESTER', 'wins!'],
            ['ELEMENTAL BALANCE', 'example, players must use'],
            ['water spells.) The winner is', 'balance.'],
            ['ATTACK STONE', 'player who struck that blow'],
            ['wins.', 'wins.'],
            ['RANGING GAMES', 'target it is 10. After all'],
            ['players have had ten shots,', 'wins.'],
            ['COMBAT', 'the combat ring. There are'],
            ['similarly no restrictions for', 'the ring and healed.'],
            ['PRIZES', 'can claim their prize!'],
        ]);
    });

    it("keeps the arrows of the pirates' phrasebook on one side of the words", () => {
        const [line] = wrapText("Cap'n -> Captain.", LINE_WIDTH, BOOK_FONT);
        expect(line).toBe("Cap'n -> Captain.");
    });
});

describe("the gnomes' recipe books", () => {
    const pagesOf = (book: IndexedBook, spread: number): string[][] =>
        layOutBook(book)[spread].pages.map(lines => lines.map(line => line.replace(/<[^<>]*>/g, '')));

    it('have an index that leads to every recipe, each on two pages of its own with a picture', () => {
        for (const book of [recipeBooks['rs:cocktail_guide'], recipeBooks['rs:gianne_s_cook_book']] as IndexedBook[]) {
            const [index, ...recipes] = layOutBook(book);
            expect([...index.links.values()]).toEqual(book.recipes.map((_, nth) => nth));
            expect(recipes.map(({ picture }) => gameId(picture!) > 0)).toEqual(book.recipes.map(() => true));
            for (const { pages } of recipes) {
                expect(pages.every(lines => lines.length <= 15)).toBe(true);
            }
        }
    });

    it('break the Fruit Blast over the lines it has on film', () => {
        expect(pagesOf(recipeBooks['rs:cocktail_guide'], 4)).toEqual([
            ['Fruit Blast', '', '', '', '', '', '', 'Ingredients:', '', 'Juice 1 pineapple', 'Juice 1 orange', 'Juice 1 lemon'],
            [
                '',
                '',
                '',
                'Mix the ingredients together',
                'in the cocktail shaker. Shake',
                'well and pour into a glass.',
                'Simply top with slices of fresh',
                'lemon to finish this light and',
                'refreshing mix.',
            ],
        ]);
    });

    it('run the Veg Ball on to the next page where the film does', () => {
        const [left, right] = pagesOf(recipeBooks['rs:gianne_s_cook_book'], 4);
        expect(left.slice(8)).toEqual([
            'As with all gnomebowl dishes,',
            'throw a ball of fresh Gianne',
            'dough into a mould. Bake',
            'this as usual. Bake this',
            'briefly. Add to the bowl two',
            'onions, two potatoes and a',
            'dash of gnome spices. Bake',
        ]);
        expect(right).toEqual([
            'the bowl in the oven once',
            'more. To finish simply top',
            'with equa leaves.',
            '',
            '',
            'Vegetable dishes are seen as',
            'luxurious food, since for most',
            'of gnome history growing',
            'vegetables was harder than',
            'finding toads and worms',
        ]);
    });
});
