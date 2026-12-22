import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { openBook } from '@plugins/items/books/book-reader';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { BOOK, Phoenix, gangsOf, setPhoenix } from './stages';

/**
 * The book "The Shield of Arrav" (377's arrav_book.rs2, from a video of the 2006 game) and the palace bookcase it is
 * kept in (quest_blackarmgang.rs2's questbookcase, 2402, whose one option is Check).
 *
 * The book's three pages are 377's, each with its own line breaks; they are laid out over the reader's pages as they fit.
 */
const BOOK_TITLE = 'The Shield of Arrav';
/** 377's three pages: `|` breaks a line. */
export const BOOK_PAGES = [
    `The Shield of Arrav||by A. R. Wright||||Arrav is probably the best known hero of the 4th age. Many legends are told of his heroics. One surviving artefact from the 4th age is a fabulous|shield.||This shield is believed to have once belonged to Arrav and is now indeed known as the Shield of Arrav. For over 150 years it was the prize piece in the royal museum of Varrock.`,
    `However, in the year 143 of the fifth age a gang of thieves called the Phoenix Gang broke into the museum and stole the shield in a daring raid. As a result, the current ruler, King Roald, put a 1200 gold bounty (a massive sum of money in those days) on the return of the shield, hoping that one of the culprits would betray his fellows out of greed.`,
    `This tactic did not work however, and the thieves who stole the shield have since gone on to become the most powerful crime gang in Varrock, despite making an enemy of the Royal Family many years ago.|||The reward for the return of the shield still stands.`,
];

/** Reading the book: the Phoenix route's step once Reldo has told of it. */
export const readBook: itemInteractionActionHandler = ({ player }) => {
    if (gangsOf(player).phoenix === Phoenix.started) {
        setPhoenix(player, Phoenix.readBook);
    }
    openBook(player, BOOK_TITLE, BOOK_PAGES);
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
