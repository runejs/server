import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type ShelfBook, rememberBook, shelfOf } from './bookshelf';
import { homeOf } from './home';
import { piecesOf } from './rooms';

/**
 * "Bookcases in any room contain any useful quest books from quests you have completed, simply browse the bookcase for a book, remove it and read it"
 * (Jagex's manual, article 2558). They are listed in the chatbox, four to a page, "Finish" under the last (the RuneScape wiki, August 2007).
 *
 * UNVERIFIED (MF-121): the word that leads to the next page; what is said and done on taking a book, which is Old School's of today (recording 1885, tick
 * 3759); that a player has one of a book at a time, that a full pack takes none, and that nothing is said of either, nor of a book put back. A film of 2006-07
 * of a bookcase searched would settle them.
 */
const BOOKCASES = piecesOf('parlour', 'bookcase').flatMap(({ objects }) => objects);
const PAGE = 4;
const MORE = 'More';
const FINISH = 'Finish';
/** poh_larder_examine */
const TAKE = 3659;

const choose = async (player: Player, shelf: ShelfBook[]): Promise<string | null> => {
    for (let from = 0; from < shelf.length; from += PAGE) {
        let wanted: string | null = null;
        let more = false;
        const rows = shelf
            .slice(from, from + PAGE)
            .flatMap(({ called, book }): [string, DialogueTree] => [called, [execute(() => (wanted = book))]]);
        const last: [string, DialogueTree] = from + PAGE < shelf.length ? [MORE, [execute(() => (more = true))]] : [FINISH, []];
        await dialogue([player], [options => [...rows, ...last]]);
        if (!more) {
            return wanted;
        }
    }
    return null;
};

const search: objectInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    const book = await choose(player, shelfOf(player));
    if (!book || homeOf(player) !== home || player.hasItemInInventory(book) || !player.giveItem(book)) {
        return;
    }
    player.playAnimation(TAKE);
    player.sendMessage('You take the book.');
};

const putBack: itemOnObjectActionHandler = ({ player, item }) => {
    if (!homeOf(player)) {
        return;
    }
    const key = findItem(item.itemId)?.key;
    if (shelfOf(player).some(({ book }) => book === key)) {
        player.removeFirstItem(item.itemId);
    } else {
        // The RuneScape wiki, 8 December 2006, and the same words in 2007 and 2014
        player.sendMessage("There doesn't seem to be space for that on the bookcase.");
    }
};

const watched = new WeakSet<Player>();

/** Whatever book a player comes to have, from here on or before, their shelves know. */
const watchBooks = ({ player }: PlayerInitAction): void => {
    const remember = (id: number | undefined): void => {
        const key = id === undefined ? undefined : findItem(id)?.key;
        if (key) {
            rememberBook(player, key);
        }
    };
    for (const { items } of [player.inventory, player.bank]) {
        items.forEach(item => remember(item?.itemId));
    }
    if (!watched.has(player)) {
        watched.add(player);
        player.inventory.containerUpdated.subscribe(({ item }) => remember(item?.itemId));
    }
};

export default {
    pluginId: 'rs:house_bookcases',
    hooks: [
        { type: 'player_init', handler: watchBooks },
        { type: 'object_interaction', objectIds: BOOKCASES, options: 'search', walkTo: true, handler: search },
        { type: 'item_on_object', objectIds: BOOKCASES, walkTo: true, handler: putBack },
    ],
} satisfies ContentPlugin;
