import type { Player } from '@engine/world/actor/player/player';
import plugin from './cooks-assistant-quest.plugin';
import { gameId } from '@engine/config/item-keys';

/**
 * The journal during the quest, as the 2006 game wrote it: an ingredient still to find, one found and carried,
 * or one already handed over and struck through.
 */
describe("the Cook's Assistant journal while the quest is under way", () => {
    const journalAt50 = plugin.quests[0].journalHandler[50] as (player: Player) => string;

    const playerWith = (inventory: number[], given: { [key: string]: boolean }): Player =>
        ({
            hasItemInInventory: (itemId: number) => inventory.includes(itemId),
            getQuest: () => ({ metadata: given }),
        }) as unknown as Player;

    describe('with nothing found yet', () => {
        const journal = journalAt50(playerWith([], {}));

        it('says where to find each ingredient', () => {
            expect(journal).toContain('I need to find a <col=800000>bucket of milk.</col>');
            expect(journal).toContain('I need to find a <col=800000>pot of flour.</col>');
            expect(journal).toContain('I need to find an <col=800000>egg.</col>');
        });
    });

    describe('with the milk in the inventory', () => {
        const journal = journalAt50(playerWith([gameId('rs:bucket_of_milk')], {}));

        it('says the milk is found and to be given', () => {
            expect(journal).toContain('I have found a <col=800000>bucket of milk</col> to give to the cook.');
        });
    });

    describe('after the milk was handed over', () => {
        const journal = journalAt50(playerWith([], { givenMilk: true }));

        it('strikes the milk through as given', () => {
            expect(journal).toContain('@str@I have given the cook a bucket of milk.@end@');
        });

        it('no longer says it is still to be found', () => {
            expect(journal).not.toContain('bucket of milk</col> to give');
        });
    });

    describe('after everything but the flour was handed over', () => {
        const journal = journalAt50(playerWith([], { givenMilk: true, givenEgg: true }));

        it('lists the flour as the one thing left', () => {
            expect(journal).toContain('@str@I have given the cook a bucket of milk.@end@');
            expect(journal).toContain('I need to find a <col=800000>pot of flour.</col>');
            expect(journal).toContain('@str@I have given the cook an egg.@end@');
        });
    });
});
