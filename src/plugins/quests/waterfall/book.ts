import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { openBook } from '@plugins/items/books/book-reader';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { waitsThere } from '@plugins/quests/waits-there';
import * as book from '../../../../data/config/book-on-baxtorian.json';
import { BOOK, Stage, carries, reach, stageOf } from './stages';

/** Hadley's books upstairs, and the one on Baxtorian: quest_waterfall.rs2 and baxtorian_book.rs2. */
export const searchBookcase: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the books...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (stageOf(player) < Stage.spokenToHudon) {
        player.sendMessage('You find nothing of interest.');
    } else if (carries(player, BOOK)) {
        player.sendMessage('but find nothing of interest.');
    } else {
        player.sendMessage("You find a book named 'Book on Baxtorian'");
        giveOrDrop(player, { itemId: gameId(BOOK), amount: 1 });
    }
};

export const readBook: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('The book is old with many pages missing,');
    player.sendMessage('a few are translated from elven into common tongue.');
    reach(player, Stage.readBook);
    openBook(player, book.title, book.pages);
};
