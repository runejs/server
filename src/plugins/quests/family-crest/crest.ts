import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { CREST, PIECES, carries } from './stages';

/** The three pieces put together, any one on any other; one on itself does nothing. */
export const joinPieces = ({ player, usedItem, usedWithItem }: ItemOnItemAction): void => {
    if (usedItem.itemId === usedWithItem.itemId) {
        return;
    }
    if (!PIECES.every(piece => carries(player, piece))) {
        player.sendMessage('You still need one more piece of the crest.');
        return;
    }
    PIECES.forEach(piece => player.removeFirstItem(piece));
    player.giveItem({ itemId: gameId(CREST), amount: 1 });
    player.sendMessage('You have restored the Family Crest.');
};
