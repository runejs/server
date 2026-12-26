import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { openBook } from '@plugins/items/books/book-reader';
import { readLetter } from '@plugins/items/books/papers.plugin';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as notes from '../../../../data/config/varmens-notes.json';
import { NOTES, Trail, carries, stateOf, update } from './stages';

/** Elissa's letter in the ruins, and Varmen's notes in the Exam Centre: golem_b.rs2 and golem_notes.rs2. */

export const readElissasLetter: itemInteractionActionHandler = action => {
    if (stateOf(action.player).trail === Trail.none) {
        update(action.player, { trail: Trail.readLetter });
    }
    readLetter(action);
};

// UNVERIFIED (CQ-103): how long the search takes. Lost City 377 has three ticks; it was two in OSRS recording 3333 (t622) and four in
// 1788 (t4152). A film whose clock can be trusted would settle it.
const SEARCH_TICKS = 3;

export const searchBookcase: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the bookcase...');
    try {
        await player.delayManager.scriptDelay(SEARCH_TICKS - 1);
    } catch {
        return;
    }
    if (stateOf(player).trail < Trail.askedElissa) {
        player.sendMessage('You find nothing of interest.');
        return;
    }
    if (carries(player, NOTES)) {
        player.sendMessage("You already have Varmen's expedition notes, so you find nothing of interest.");
        return;
    }
    giveOrDrop(player, { itemId: gameId(NOTES), amount: 1 });
    await dialogue([player], [item => [NOTES, `You find Varmen's expedition notes.`]]);
};

export const readNotes: itemInteractionActionHandler = ({ player }) => {
    if (stateOf(player).trail === Trail.askedElissa) {
        update(player, { trail: Trail.readNotes });
    }
    openBook(player, notes.title, notes.pages);
};
