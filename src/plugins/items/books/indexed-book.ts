import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { layOut } from './book-reader';

/**
 * The 435 cache's book with an index (interface 27), as the gnomes' two recipe books have it on film (28 May 2007, YouTube
 * cC26OwAULXM at 1:30, and bER-X9Vkqk4 at 1:07): the names of its recipes on the first two pages, each a click away; every recipe
 * on two pages of its own, with its picture; and "First Page" back to the index. A line of a page is a text, a text to be clicked
 * and a picture's place, all three in the cache at the same height.
 */
export const INDEXED_BOOK = 27;
const TITLE = 3;
const PREVIOUS = { arrow: 94, layer: 95 };
const NEXT = { arrow: 96, layer: 97 };
const PAGE_NUMBERS = [98, 99];
const FIRST_PAGE = 160;
const LINES = 15;
/** The children of a line of the left page and of the right: its text, its link in a layer, and its picture's in another. */
const TEXTS = [33, 48];
const LINKS = [100, 130];
const PICTURES = [4, 64];
/** The picture of the left page's last line alone does not follow its layer. */
const LAST_PICTURE = 63;
const HEADING = (text: string): string => `<col=000080>${text}</col>`;
/** The widest line on film is 200 ("luxurious food, since for most"); one of 201 was broken ("dough into a mould. Bake | this"). `wrapText` breaks at this. */
const LINE_WIDTH = 201;
const BOOK_FONT = 497;
// UNVERIFIED (MT-47): how large a recipe's picture is, in percent of an item in the pack, and the shade of the headings, by eye from
// those films. A recording of the book would settle them.
const PICTURE_SIZE = 200;

export interface IndexedBook {
    title: string;
    /** The parts of the index: a heading on a line of a page, a gap, and the names of its recipes. */
    index: { heading: string; page: string; line: number; gap: number; recipes: number }[];
    /** The lines a recipe's picture and its texts begin on; what is too long for the left page runs on to the right. */
    pictureLine: number;
    leftLine: number;
    rightLine: number;
    recipes: { name: string; indexed?: string; picture: string; left: string; right?: string }[];
}

/** Two pages side by side; a line in the index leads to a recipe. */
interface Spread {
    pages: [string[], string[]];
    links: Map<number, number>;
    picture?: string;
}

const wrap = (line: string): string[] => wrapText(line, LINE_WIDTH, BOOK_FONT);
const blank = (lines: number): string[] => new Array<string>(lines).fill('');
/** A link by its page and line. */
const linkChild = (page: number, line: number): number => LINKS[page] + 2 * line + 1;

const layOutIndex = ({ index, recipes }: IndexedBook): Spread => {
    const pages: Spread['pages'] = [blank(LINES), blank(LINES)];
    const links: Spread['links'] = new Map();
    let recipe = 0;
    for (const { heading, page, line, gap, recipes: count } of index) {
        const side = page === 'left' ? 0 : 1;
        pages[side][line] = HEADING(heading);
        for (let nth = 0; nth < count; nth++, recipe++) {
            const at = line + gap + 1 + nth;
            pages[side][at] = recipes[recipe].indexed ?? recipes[recipe].name;
            links.set(linkChild(side, at), recipe);
        }
    }
    return { pages, links };
};

/** The index, then every recipe. */
export const layOutBook = (book: IndexedBook): Spread[] => [
    layOutIndex(book),
    ...book.recipes.map(({ name, picture, left, right }): Spread => {
        const [first, second = []] = layOut([`${blank(book.leftLine).join('|')}|${left}`], wrap);
        first[0] = HEADING(name);
        const beside = right ? [...blank(book.rightLine), ...right.split('|').flatMap(wrap)] : second;
        return { pages: [first, beside], links: new Map(), picture };
    }),
];

const openBooks = new WeakMap<Player, { book: IndexedBook; spreads: Spread[]; at: number }>();

const show = (player: Player, book: IndexedBook, spreads: Spread[], at: number): void => {
    openBooks.set(player, { book, spreads, at });
    const change = (childId: number, options: { text?: string; hidden?: boolean }) =>
        player.modifyWidget(INDEXED_BOOK, { childId, ...options });
    const { pages, links, picture } = spreads[at];
    change(TITLE, { text: book.title });
    pages.forEach((lines, page) => {
        for (let line = 0; line < LINES; line++) {
            const text = lines[line] ?? '';
            const linked = links.has(linkChild(page, line));
            change(TEXTS[page] + line, { text: linked ? '' : text });
            change(linkChild(page, line) - 1, { hidden: !linked });
            if (linked) {
                change(linkChild(page, line), { text });
            }
            change(PICTURES[page] + 2 * line, { hidden: !(picture && page === 0 && line === book.pictureLine) });
        }
        change(PAGE_NUMBERS[page], { text: `${2 * at + page + 1}` });
    });
    if (picture) {
        const layer = PICTURES[0] + 2 * book.pictureLine;
        const child = book.pictureLine === LINES - 1 ? LAST_PICTURE : layer + 1;
        player.outgoingPackets.setItemOnWidget(INDEXED_BOOK, child, gameId(picture), PICTURE_SIZE);
    }
    change(PREVIOUS.layer, { hidden: at === 0 });
    change(NEXT.layer, { hidden: at === spreads.length - 1 });
    // Opened anew each time: all that is clicked are "Continue" buttons, which the client locks until an interface opens
    player.interfaceState.openWidget(INDEXED_BOOK, { slot: 'screen', multi: false });
};

export const openIndexedBook = (player: Player, book: IndexedBook): void => show(player, book, layOutBook(book), 0);

const turnTo: widgetInteractionActionHandler = ({ player, childId }) => {
    const open = openBooks.get(player);
    if (!open) {
        return;
    }
    const { book, spreads, at } = open;
    const recipe = spreads[at].links.get(childId);
    const to = recipe !== undefined ? recipe + 1 : childId === FIRST_PAGE ? 0 : at + (childId === NEXT.arrow ? 1 : -1);
    if (to >= 0 && to < spreads.length) {
        show(player, book, spreads, to);
    }
};

/** The arrows, "First Page" and the names in the index. */
export const indexedBookHook = {
    type: 'widget_interaction' as const,
    widgetIds: INDEXED_BOOK,
    childIds: [PREVIOUS.arrow, NEXT.arrow, FIRST_PAGE, ...[0, 1].flatMap(page => blank(LINES).map((_, line) => linkChild(page, line)))],
    handler: turnTo,
};
