import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';

const NOTES = 'rs:stronghold_notes';
const RUMMAGE = 881;

/**
 * Litara's brother, by the first door, and the notes he left (tip.it's guide, 12 October 2006, has the book).
 *
 * UNVERIFIED (SOS-17): the lines, the animation, and that one with the notes finds nothing are 2009scape's. A film of him searched would
 * settle them.
 */
export const searchExplorer: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(RUMMAGE);
    if (player.inventory.has(NOTES) || player.bank.has(NOTES)) {
        player.sendMessage("You don't find anything.");
        return;
    }
    const found = await dialogue(
        [player],
        [text => `You rummage around in the dead explorer's bag.....`, text => 'You find a book of hand written notes.'],
    );
    if (found) {
        giveOrDrop(player, { itemId: gameId(NOTES), amount: 1 });
    }
};
