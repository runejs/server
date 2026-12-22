import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { wrapText } from '@engine/util/strings';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { BOOK, Phoenix, gangsOf, setPhoenix } from './stages';

/**
 * The book "The Shield of Arrav" (377's arrav_book.rs2, from a video of the 2006 game) and the palace bookcase it is
 * kept in (quest_blackarmgang.rs2's questbookcase, 2402, whose one option is Check).
 *
 * The 435 cache's book interface (26) shows two pages at a time: its title, fifteen lines a page, and a back and a
 * forward arrow at the foot that it hides where there is no page to turn to. The book's three pages are 377's, each
 * with its own line breaks; they are laid out over the interface's pages as they fit.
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

const BOOK_TITLE = 'The Shield of Arrav';
/** 377's three pages: `|` breaks a line. */
export const BOOK_PAGES = [
    `The Shield of Arrav||by A. R. Wright||||Arrav is probably the best known hero of the 4th age. Many legends are told of his heroics. One surviving artefact from the 4th age is a fabulous|shield.||This shield is believed to have once belonged to Arrav and is now indeed known as the Shield of Arrav. For over 150 years it was the prize piece in the royal museum of Varrock.`,
    `However, in the year 143 of the fifth age a gang of thieves called the Phoenix Gang broke into the museum and stole the shield in a daring raid. As a result, the current ruler, King Roald, put a 1200 gold bounty (a massive sum of money in those days) on the return of the shield, hoping that one of the culprits would betray his fellows out of greed.`,
    `This tactic did not work however, and the thieves who stole the shield have since gone on to become the most powerful crime gang in Varrock, despite making an enemy of the Royal Family many years ago.|||The reward for the return of the shield still stands.`,
];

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

/** Which two pages each reader has open: the left one's index. */
const openAt = new WeakMap<Player, number>();

const showSpread = (player: Player, pages: string[][], left: number): void => {
    openAt.set(player, left);
    [LEFT_LINES, RIGHT_LINES].forEach((children, side) => {
        const lines = pages[left + side] ?? [];
        children.forEach((childId, line) => player.modifyWidget(BOOK_INTERFACE, { childId, text: lines[line] ?? '' }));
    });
    player.modifyWidget(BOOK_INTERFACE, { childId: PREVIOUS_LAYER, hidden: left === 0 });
    player.modifyWidget(BOOK_INTERFACE, { childId: NEXT_LAYER, hidden: left + 2 >= pages.length });
};

const bookPages = (): string[][] => layOut(BOOK_PAGES, line => wrapText(line, LINE_WIDTH, BOOK_FONT));

/** Reading the book: the Phoenix route's step once Reldo has told of it. */
export const readBook: itemInteractionActionHandler = ({ player }) => {
    if (gangsOf(player).phoenix === Phoenix.started) {
        setPhoenix(player, Phoenix.readBook);
    }
    player.modifyWidget(BOOK_INTERFACE, { childId: TITLE, text: BOOK_TITLE });
    PAGE_NUMBERS.forEach(childId => player.modifyWidget(BOOK_INTERFACE, { childId, text: '' }));
    showSpread(player, bookPages(), 0);
    player.interfaceState.openWidget(BOOK_INTERFACE, { slot: 'screen', multi: false });
};

/** The arrows at the foot of the pages. */
export const turnPage: widgetInteractionActionHandler = ({ player, childId }) => {
    const left = openAt.get(player);
    if (left === undefined) {
        return;
    }
    const pages = bookPages();
    const turnedTo = childId === NEXT_PAGE ? left + 2 : left - 2;
    if (turnedTo >= 0 && turnedTo < pages.length) {
        showSpread(player, pages, turnedTo);
    }
};

/** Checking the palace bookcase: the book is there for a player Reldo has just told of it. */
export const checkBookcase: objectInteractionActionHandler = async ({ player }) => {
    if (gangsOf(player).phoenix !== Phoenix.started) {
        player.sendMessage('A large collection of books.');
        return;
    }
    if (player.inventory.has(BOOK)) {
        player.sendMessage(`You already own 'The Shield of Arrav', the book that was kept here.`);
        return;
    }
    const read = await dialogue(
        [player],
        [
            player => [Mood.happy, `Aha! 'The Shield of Arrav'! Exactly what I was looking for.`],
            text => `You take the book from the bookcase.`,
        ],
    );
    if (read) {
        giveOrDrop(player, { itemId: gameId(BOOK), amount: 1 });
    }
};
