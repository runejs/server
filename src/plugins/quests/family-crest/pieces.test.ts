import { gameId } from '@engine/config/item-keys';
import { PlayerQuest } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import { holdItems, itemsHeldBy } from '@plugins/world/held-items';
import { putsPiecesRight } from './pieces';
import { Piece, QUEST_ID, Stage, stateOf } from './stages';

describe('the pieces handed out crosswise', () => {
    const KEEPER = 'rs:somebody';
    const one = (key: string) => ({ itemId: gameId(key), amount: 1 });

    const playerAt = (progress: number, metadata = {}): Player => {
        const quest = Object.assign(new PlayerQuest(QUEST_ID), { progress, metadata });
        return {
            getQuest: () => quest,
            inventory: new ItemContainer(28),
            bank: new ItemContainer(400),
            savedMetadata: {},
        } as unknown as Player;
    };
    const has = ({ inventory, bank }: Player) => [Piece.caleb, Piece.avan].map(key => [inventory.amount(key), bank.amount(key)]);

    it('are put right wherever they are, each in its own slot, and once', () => {
        const player = playerAt(Stage.spokenToJohnathon);
        player.inventory.set(5, one(Piece.avan));
        player.inventory.set(6, one(Piece.johnathon));
        player.bank.set(2, one(Piece.caleb));
        holdItems(player, KEEPER, [one(Piece.avan), one('rs:lobster')]);

        for (let logins = 0; logins < 2; logins++) {
            putsPiecesRight(player);
            expect(has(player)).toEqual([
                [1, 0],
                [0, 1],
            ]);
            expect([player.inventory.items[5]?.itemId, player.inventory.items[6]?.itemId]).toEqual([
                gameId(Piece.caleb),
                gameId(Piece.johnathon),
            ]);
            expect(itemsHeldBy(player, KEEPER)).toEqual([one(Piece.caleb), one('rs:lobster')]);
        }
    });

    it('are left alone of who has them from the right brother', () => {
        const player = playerAt(Stage.toldOfAvan, { piecesAreRight: true });
        player.inventory.set(0, one(Piece.caleb));
        putsPiecesRight(player);
        expect(has(player)).toEqual([
            [1, 0],
            [0, 0],
        ]);
    });

    it('leave no trace on who has not begun', () => {
        const player = playerAt(Stage.notStarted);
        putsPiecesRight(player);
        expect(stateOf(player).piecesAreRight).toBe(false);
    });
});
