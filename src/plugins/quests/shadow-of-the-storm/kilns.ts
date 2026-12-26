import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { openBook } from '@plugins/items/books/book-reader';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as confession from '../../../../data/config/confession-of-ellemar.json';
import { BOOK, Stage, stageOf, stateOf } from './stages';

/** The four broken kilns of Uzer, in one of which Josef has hidden the book: 572 t1036, 3333 t1970. They can be looked into only then. */
export const KILNS = ['rs:object/10242', 'rs:object/10243', 'rs:object/10244', 'rs:object/10245'] as const;
const SEARCHES = 881;

export const lookInKiln =
    (kiln: number): objectInteractionActionHandler =>
    async ({ player }) => {
        if (stageOf(player) < Stage.knowsOfKiln) {
            return;
        }
        player.playAnimation(SEARCHES);
        if (stateOf(player).kiln !== kiln) {
            await dialogue([player], [text => `You look in the kiln but you see only sand and fragments of ancient golems.`]);
            return;
        }
        if (player.inventory.has(BOOK)) {
            await dialogue([player], [text => `You have already found the book.`]);
            return;
        }
        giveOrDrop(player, { itemId: gameId(BOOK), amount: 1 });
        await dialogue([player], [item => [BOOK, `You find a book in the kiln.`]]);
    };

export const readBook: itemInteractionActionHandler = ({ player }) => openBook(player, confession.title, confession.pages);
