import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { holdItems, keepersOf, releaseItems } from '@plugins/world/held-items';
import { Piece, Stage, stageOf, stateOf, update } from './stages';

/**
 * When the quest first went live, on 26 December 2026, Caleb handed out Avan's piece and Avan Caleb's. Whoever has one of those gets the one it
 * should have been, once, as they log in: else its giver would find his own missing and hand out another, and the crest want a piece nobody gives.
 */
export const putsPiecesRight = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted || stateOf(player).piecesAreRight) {
        return;
    }
    const [calebs, avans] = [gameId(Piece.caleb), gameId(Piece.avan)];
    const other: Record<number, number> = { [calebs]: avans, [avans]: calebs };
    const isEither = (item: Item | null): item is Item => !!item && item.itemId in other;
    const righted = (item: Item): Item => ({ ...item, itemId: other[item.itemId] });

    for (const container of [player.inventory, player.bank]) {
        [...container.items].forEach((item, slot) => {
            if (isEither(item)) {
                container.set(slot, righted(item));
            }
        });
    }
    for (const keeper of keepersOf(player)) {
        holdItems(
            player,
            keeper,
            releaseItems(player, keeper).map(item => (isEither(item) ? righted(item) : item)),
        );
    }
    update(player, { piecesAreRight: true });
};
