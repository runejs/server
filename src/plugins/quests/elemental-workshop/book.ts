import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { openBook } from '@plugins/items/books/book-reader';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { BATTERED_BOOK, KEY, SLASHED_BOOK, begins, hasBegun, stateOf, update } from './stages';

/** The book of the elemental shield, in the house south-west of Seers' Village's bank, and the key in its spine. */
export const BOOKCASE = 3389;

const TITLE = 'Book of the elemental shield';
/** elemental_workshop_shield_book.rs2, the apostrophe its own. */
const PAGES = [
    `Within the pages of this book you will find the secret to working the very elements themselves. Early in the fifth age, a new ore was discovered. This ore has a unique property of absorbing, transforming or focusing elemental energy. A workshop was erected close by to work this new material. The workshop was set up for artisans and inventors to be able to come and create devices made from the unique ore, found only in the village of the Seer's.`,
    `After some time of successful industry the true power of this ore became apparent, as greater and more powerful weapons were created. Realising the threat this posed, the magi of the time closed down the workshop and bound it under lock and key, also trying to destroy all knowledge of manufacturing processes. Yet this book remains and you may still find a way to enter the workshop within this leather bound volume.`,
];

const gives = (player: Player, key: string): void => giveOrDrop(player, { itemId: gameId(key), amount: 1 });

const findsBook = (player: Player, book: string): DialogueTree => {
    if (player.inventory.has(book)) {
        return [
            item => [book, `There is a book here titled 'The Elemental Shield'. It can stay here, as you have a copy in your backpack.`],
        ];
    }
    if (!player.inventory.hasSpace()) {
        return [
            item => [book, `You find a book titled 'The Elemental Shield'. It can stay here, as you don't have space in your backpack.`],
        ];
    }
    return [execute(() => gives(player, book)), item => [book, `You find a book titled 'The Elemental Shield'.`]];
};

/**
 * The book as it is by then, whole or cut, and with a cut one the key for whoever has lost it: "clicking 'click here to continue' after" (the
 * RuneScape wiki's Battered key, 16 December 2007).
 */
export const searchesBookcase = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const { foundKey } = stateOf(player);
    const lacksKey = foundKey && !player.inventory.has(KEY);
    await dialogue(
        [player],
        [
            ...findsBook(player, foundKey ? SLASHED_BOOK : BATTERED_BOOK),
            ...(lacksKey ? ([item => [KEY, `You also find a key.`], execute(() => gives(player, KEY))] as DialogueTree) : []),
        ],
    );
};

export const readsBook = ({ player }: ItemInteractionAction): void => {
    player.sendMessage('The book has two parts: an introduction and an instruction section.');
    player.sendMessage('You flip the book open to the introduction and start reading.');
    begins(player);
    openBook(player, TITLE, PAGES, { byOpening: true });
};

/** A knife, or a weapon with a slash among its blows. */
const isBlade = ({ itemId }: Item): boolean =>
    itemId === gameId('rs:knife') || findItem(itemId)?.equipmentData?.weaponInfo?.animations?.attack?.slash !== undefined;

export const cutsBook = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }: ItemOnItemAction): void => {
    const isBookUsed = usedItem.itemId === gameId(BATTERED_BOOK);
    const [blade, slot] = isBookUsed ? [usedWithItem, usedSlot] : [usedItem, usedWithSlot];
    if (!hasBegun(player) || !isBlade(blade)) {
        player.sendMessage("You don't want to damage the book.");
        return;
    }
    player.sendMessage('You make a small cut in the spine of the book.');
    player.sendMessage('Inside you find a small, old, battered key.');
    player.inventory.set(slot, { itemId: gameId(SLASHED_BOOK), amount: 1 });
    if (!player.inventory.hasSpace()) {
        player.sendMessage('You drop the key on the floor as you have no space in your backpack.');
    }
    gives(player, KEY);
    update(player, { foundKey: true });
};
