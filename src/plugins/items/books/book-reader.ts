import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Reading a book in the 435 cache's own (interface 26). It shows two pages at a time: a title, fifteen lines a page, and a back
 * and a forward arrow at the foot that it hides where there is no page to turn to.
 */
export const BOOK_INTERFACE = 26;
const TITLE = 3;
/** The lines of the left page, top to bottom, then of the right. */
const LEFT_LINES = [102, ...Array.from({ length: 14 }, (_, i) => 73 + i)];
const RIGHT_LINES = Array.from({ length: 15 }, (_, i) => 87 + i);
const PAGE_NUMBERS = [68, 69];
/** The arrows (each in a layer of its own, which is what is hidden). */
export const PREVIOUS_PAGE = 64;
export const NEXT_PAGE = 66;
const PREVIOUS_LAYER = 65;
const NEXT_LAYER = 67;
/**
 * Where `wrapText` breaks a page's lines, and the font they are drawn in: lines of 200 pixels stay whole, and one of 201 is broken. So in the OSRS wiki's pictures of
 * the Game Book ("Narras of Ardougne in order"; "FAIRY TREASURE | HUNT"), and on film in the gnomes' recipe books ("luxurious food, since for most"; "dough into a
 * mould. Bake | this").
 */
export const LINE_WIDTH = 201;
export const BOOK_FONT = 497;
const LINES_PER_PAGE = LEFT_LINES.length;

/**
 * The interface's pages for a book's text, in which `|` breaks a line: each of its pages begins a page of the interface, and one longer than a
 * page runs on to the next.
 */
export const layOut = (pages: string[], wrap: (line: string) => string[]): string[][] =>
    pages.flatMap(page => {
        const lines = page.split('|').flatMap(line => (line === '' ? [''] : wrap(line)));
        const laidOut: string[][] = [];
        for (let start = 0; start < lines.length; start += LINES_PER_PAGE) {
            laidOut.push(lines.slice(start, start + LINES_PER_PAGE));
        }
        return laidOut;
    });

/** The book each reader has open, and the left one of the two pages it is open at. */
const openBooks = new WeakMap<Player, { pages: string[][]; left: number; readToEnd?: () => void }>();

const showSpread = (player: Player, pages: string[][], left: number, readToEnd?: () => void): void => {
    openBooks.set(player, { pages, left, readToEnd });
    [LEFT_LINES, RIGHT_LINES].forEach((children, side) => {
        const lines = pages[left + side] ?? [];
        children.forEach((childId, line) => player.modifyWidget(BOOK_INTERFACE, { childId, text: lines[line] ?? '' }));
    });
    player.modifyWidget(BOOK_INTERFACE, { childId: PREVIOUS_LAYER, hidden: left === 0 });
    player.modifyWidget(BOOK_INTERFACE, { childId: NEXT_LAYER, hidden: left + 2 >= pages.length });
    // Opened anew for every spread: the arrows are "Continue" buttons, which the client locks once one is clicked until an
    // interface opens
    player.interfaceState.openWidget(BOOK_INTERFACE, { slot: 'screen', multi: false });
    if (left + 2 >= pages.length) {
        readToEnd?.();
    }
};

interface BookOptions {
    /** Called when the last page is turned to. */
    readToEnd?: () => void;
    /** Each of its texts begins an opening of its own, on the left and on to the right: a diary, two of whose days never face each other. */
    byOpening?: boolean;
}

/** Fills up with an empty page what would have the next text begin on the right. */
const toOpenings = (pages: string[][]): string[][] => (pages.length % 2 === 0 ? pages : [...pages, []]);

/** Opens a book at its first page. */
export const openBook = (player: Player, title: string, text: string[], { readToEnd, byOpening = false }: BookOptions = {}): void => {
    player.modifyWidget(BOOK_INTERFACE, { childId: TITLE, text: title });
    PAGE_NUMBERS.forEach(childId => player.modifyWidget(BOOK_INTERFACE, { childId, text: '' }));
    const wrap = (line: string): string[] => wrapText(line, LINE_WIDTH, BOOK_FONT);
    const pages = byOpening ? text.flatMap(each => toOpenings(layOut([each], wrap))) : layOut(text, wrap);
    showSpread(player, pages, 0, readToEnd);
};

/** The arrows at the foot of the pages. */
export const turnPage: widgetInteractionActionHandler = ({ player, childId }) => {
    const open = openBooks.get(player);
    if (!open) {
        return;
    }
    const turnedTo = childId === NEXT_PAGE ? open.left + 2 : open.left - 2;
    if (turnedTo >= 0 && turnedTo < open.pages.length) {
        showSpread(player, open.pages, turnedTo, open.readToEnd);
    }
};
