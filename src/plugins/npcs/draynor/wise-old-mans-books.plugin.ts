import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { openBook } from '@plugins/items/books/book-reader';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { BOOK_OF_FOLKLORE, BOOK_ON_CHICKENS, STRANGE_BOOK_SECTIONS } from './wise-old-mans-books';

/**
 * The bookshelves in the Wise Old Man's house in Draynor Village. What each says, and when, is recorded shelf by shelf on
 * these same objects (OSRS cap3202, cap3209, cap1768); the shelves date from 23 August 2005 (OSRS wiki). A search may turn
 * up one of his three books, and the shelves of tinderboxes hand one to a player who has none.
 *
 * Not here, as he has no script yet: to a player who has never spoken to him he says "It'd be politer to come and talk to
 * me before you start messing around with my possessions!", and the shelves stay shut (OSRS wiki, Transcript:Wise Old Man).
 */
const BOOKS = 'The bookshelf contains lots of antiquarian books';
const PLAIN_SHELVES = [
    'rs:object/7058',
    'rs:object/7065',
    'rs:object/7068',
    'rs:object/7071',
    'rs:object/7074',
    'rs:object/7076',
    'rs:object/7077',
    'rs:object/7081',
    'rs:object/7082',
    'rs:object/9146',
    'rs:object/9147',
];
const TOY_SHELVES = ['rs:object/7066', 'rs:object/7072', 'rs:object/7078'];
const TINDERBOX_SHELVES = ['rs:object/7073', 'rs:object/7079'];
const STATUE_SHELF = ['rs:object/7089'];

const STRANGE_BOOK = 'rs:strange_book';
const FOLKLORE = 'rs:book_of_folklore';
const CHICKENS = 'rs:book_on_chickens';
const TINDERBOX = 'rs:tinderbox';

/** What the player thinks of the tinderboxes: the first and third are recorded, the wiki's transcript has all four. */
const TINDERBOX_REMARKS = [
    `Ok, that's weird!`,
    `Is it really safe to keep these here?`,
    `Why does he want all these tinderboxes?`,
    `What the heck could he be planning with all these tinderboxes?`,
];

const has = (player: Player, key: string): boolean => player.inventory.has(key) || player.bank.has(key);

/** The books a search turns up: each half the time, while the player has no copy in their pack or bank (OSRS wiki). */
// UNVERIFIED (SO-5): that the odds were one in two in 2006 is OSRS's; the line for a find is 2009scape's, and the tinderbox
// is given without one. A recording or 2005-07 video of a book found would settle it.
const FINDS = [
    { key: STRANGE_BOOK, name: 'Strange Book' },
    { key: FOLKLORE, name: 'Book of folklore' },
    { key: CHICKENS, name: 'Book on chickens' },
];

const turnUp = (player: Player): void => {
    for (const { key, name } of FINDS) {
        if (!has(player, key) && random() < 0.5) {
            giveOrDrop(player, { itemId: gameId(key), amount: 1 });
            player.sendMessage(`You search the bookcase and find a book named '${name}'.`);
        }
    }
};

const search =
    (line: string, after: (player: Player) => DialogueTree = () => []): objectInteractionActionHandler =>
    async ({ player }) => {
        turnUp(player);
        await dialogue([player], [text => line, ...after(player)]);
    };

const remarkOnTinderboxes = (player: Player): DialogueTree => {
    if (!player.inventory.has(TINDERBOX)) {
        giveOrDrop(player, { itemId: gameId(TINDERBOX), amount: 1 });
    }
    return [player => [Mood.quiz, TINDERBOX_REMARKS[Math.floor(random() * TINDERBOX_REMARKS.length)]]];
};

const shelves = (objectIds: string[], handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options: 'search',
    walkTo: true,
    handler,
});

/** The strange book asks which of its sections to read. */
const readStrangeBook = async ({ player }: ItemInteractionAction): Promise<void> => {
    let section: (typeof STRANGE_BOOK_SECTIONS)[number] | undefined;
    await dialogue(
        [player],
        [
            options =>
                titled(
                    'Pick a section to read:',
                    STRANGE_BOOK_SECTIONS.flatMap(each => [each.title, [execute(() => (section = each))]]),
                ),
        ],
    );
    // Once the menu has closed, which would close the book with it
    if (section) {
        openBook(player, section.title, [section.text]);
    }
};

const read =
    ({ title, text }: { title: string; text: string }) =>
    ({ player }: ItemInteractionAction): void =>
        openBook(player, title, [text]);

/** Any of them used on him: he takes back every copy of all three in the pack. */
const giveBack: itemOnNpcActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'oldMan' }],
        [
            player => [Mood.quiz, `Do you think I need to keep this?`],
            oldMan => [Mood.neutral, `That's mine. I'll take it back, thank you very much!`],
            execute(() => {
                for (const { key } of FINDS) {
                    while (player.inventory.has(key)) {
                        player.removeFirstItem(gameId(key));
                    }
                }
            }),
        ],
    );
};

const reads = (itemIds: string, handler: (action: ItemInteractionAction) => void | Promise<void>) => ({
    type: 'item_interaction' as const,
    widgets: widgets.inventory,
    itemIds,
    options: 'read',
    handler,
});

export default {
    pluginId: 'rs:wise_old_mans_books',
    hooks: [
        shelves(PLAIN_SHELVES, search(`${BOOKS}.`)),
        shelves(TOY_SHELVES, search(`${BOOKS},\nand a little toy horsie.`)),
        shelves(TINDERBOX_SHELVES, search(`${BOOKS},\nand also a few tinderboxes.`, remarkOnTinderboxes)),
        shelves(STATUE_SHELF, search('The bookcase contains lots of antiquarian books,\nand a curious feline statue.')),

        reads(STRANGE_BOOK, readStrangeBook),
        reads(FOLKLORE, read(BOOK_OF_FOLKLORE)),
        reads(CHICKENS, read(BOOK_ON_CHICKENS)),

        { type: 'item_on_npc', npcs: 'rs:wise_old_man', itemIds: [STRANGE_BOOK, FOLKLORE, CHICKENS], walkTo: true, handler: giveBack },
    ],
};
