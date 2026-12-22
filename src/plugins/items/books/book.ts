import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Reading a book: the 435 cache's book interface (26) shows two pages at a time: its title, fifteen lines a page, and a
 * back and a forward arrow at the foot that it hides where there is no page to turn to.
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
/** The width of a page's lines, and the font they are drawn in. */
const LINE_WIDTH = 202;
const BOOK_FONT = 497;
const LINES_PER_PAGE = LEFT_LINES.length;

/**
 * The interface's pages for the book's text: each of its pages begins a page of the interface, and one longer than a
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

/** What each reader has open: the book's laid-out pages, and the index of the left one. */
const open = new WeakMap<Player, { pages: string[][]; left: number }>();

const showSpread = (player: Player, pages: string[][], left: number): void => {
    open.set(player, { pages, left });
    [LEFT_LINES, RIGHT_LINES].forEach((children, side) => {
        const lines = pages[left + side] ?? [];
        children.forEach((childId, line) => player.modifyWidget(BOOK_INTERFACE, { childId, text: lines[line] ?? '' }));
    });
    player.modifyWidget(BOOK_INTERFACE, { childId: PREVIOUS_LAYER, hidden: left === 0 });
    player.modifyWidget(BOOK_INTERFACE, { childId: NEXT_LAYER, hidden: left + 2 >= pages.length });
};

/** Opens a book at its first pages: `|` breaks a line, and `||` leaves one empty. */
export const openBook = (player: Player, title: string, text: string[]): void => {
    player.modifyWidget(BOOK_INTERFACE, { childId: TITLE, text: title });
    PAGE_NUMBERS.forEach(childId => player.modifyWidget(BOOK_INTERFACE, { childId, text: '' }));
    showSpread(
        player,
        layOut(text, line => wrapText(line, LINE_WIDTH, BOOK_FONT)),
        0,
    );
    player.interfaceState.openWidget(BOOK_INTERFACE, { slot: 'screen', multi: false });
};

/** The arrows at the foot of the pages. */
export const turnPage: widgetInteractionActionHandler = ({ player, childId }) => {
    const book = open.get(player);
    if (!book) {
        return;
    }
    const turnedTo = childId === NEXT_PAGE ? book.left + 2 : book.left - 2;
    if (turnedTo >= 0 && turnedTo < book.pages.length) {
        showSpread(player, book.pages, turnedTo);
    }
};
