import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { SHELF, rememberBook, shelfOf } from './bookshelf';

/** Somebody who has done these quests. */
const reader = (...done: string[]): Player =>
    ({ savedMetadata: {}, hasQuestRequirement: (quest: string) => done.includes(quest) }) as unknown as Player;
const booksOf = (player: Player): string[] => shelfOf(player).map(({ book }) => book);
const HOUSES_OWN = ['rs:construction_guide', 'rs:game_book'];

describe("the shelves of a house's bookcases", () => {
    it('list fifty books, each once and each an item', () => {
        expect(SHELF.length).toBe(50);
        expect(new Set(SHELF.map(({ book }) => gameId(book))).size).toBe(50);
        expect(new Set(SHELF.map(({ called }) => called)).size).toBe(50);
    });

    it("hold the house's own two for everybody", () => {
        expect(booksOf(reader())).toEqual(HOUSES_OWN);
    });

    it("hold a quest's book once the quest is done, and not for having had it", () => {
        const player = reader('rs:waterfall_quest');
        rememberBook(player, 'rs:book');
        expect(booksOf(player)).toEqual([...HOUSES_OWN, 'rs:book_on_baxtorian']);
        expect(player.savedMetadata).toEqual({});
    });

    it('hold a book of no quest for whoever has had it, in the order of the shelf', () => {
        const player = reader('rs:shield_of_arrav');
        for (const book of ['rs:crumbling_tome', 'rs:security_book', 'rs:security_book', 'rs:rope']) {
            rememberBook(player, book);
        }
        expect(booksOf(player)).toEqual([...HOUSES_OWN, 'rs:security_book', 'rs:book', 'rs:crumbling_tome']);
        expect(player.savedMetadata.booksHad).toEqual(['rs:crumbling_tome', 'rs:security_book']);
    });
});
