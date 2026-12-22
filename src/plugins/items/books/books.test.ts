import { gameId } from '@engine/config/item-keys';
import { wrapText } from '@engine/util/strings';
import * as data from '../../../../data/config/books.json';
import { layOut } from './book-reader';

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
        const laidOut = layOut(pages, line => wrapText(line, 202, 497));
        expect(laidOut.length).toBeGreaterThan(1);
        expect(laidOut.every(lines => lines.length <= 15)).toBe(true);
        const words = (text: string) => text.replace(/<[^<>]*>/g, '').replace(/[\s|]+/g, '');
        expect(words(laidOut.flat().join(''))).toBe(words(pages.join('')));
        // The client throws at a closing tag with none open
        for (const line of laidOut.flat()) {
            expect(line.indexOf('</col') === -1 || line.indexOf('<col=') < line.indexOf('</col')).toBe(true);
            expect([line, line.split('<col=').length]).toEqual([line, line.split('</col').length]);
        }
    });

    it("keeps the arrows of the pirates' phrasebook on one side of the words", () => {
        const [line] = wrapText("Cap'n -> Captain.", 202, 497);
        expect(line).toBe("Cap'n -> Captain.");
    });
});
