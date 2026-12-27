import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import * as abyssalBook from '../../../../data/config/abyssal-book.json';
import * as books from '../../../../data/config/books.json';
import * as recipeBooks from '../../../../data/config/gnome-recipe-books.json';
import * as securityBook from '../../../../data/config/security-book.json';
import { BOOK_INTERFACE, NEXT_PAGE, PREVIOUS_PAGE, openBook, turnPage } from './book-reader';
import { type IndexedBook, indexedBookHook, openIndexedBook } from './indexed-book';

/** Books and papers to read that belong to no quest here, and the arrows of every book the reader shows. */
const ABYSSAL_BOOK = 'rs:abyssal_book';
const SCRUMPLED_PAPER = 'rs:scrumpled_paper';
const SECURITY_BOOK = 'rs:security_book';

const readAbyssalBook: itemInteractionActionHandler = ({ player }) => openBook(player, abyssalBook.title, abyssalBook.pages);

const readSecurityBook: itemInteractionActionHandler = ({ player }) => openBook(player, securityBook.title, securityBook.pages);

/** Blurberry's cocktails and Gianne's dishes. */
const RECIPE_BOOKS: Record<string, IndexedBook> = {
    'rs:cocktail_guide': recipeBooks['rs:cocktail_guide'],
    'rs:gianne_s_cook_book': recipeBooks['rs:gianne_s_cook_book'],
};

const readRecipeBook: itemInteractionActionHandler = ({ player, itemDetails }) => openIndexedBook(player, RECIPE_BOOKS[itemDetails.key]);

interface Book {
    title: string;
    pages: string[];
    /** Each of its texts begins an opening of its own. */
    byOpening?: boolean;
}

/** The books of data/config/books.json, each with its source. */
const readBook: itemInteractionActionHandler = ({ player, itemDetails }) => {
    const { title, pages, byOpening }: Book = books[itemDetails.key as keyof typeof books];
    openBook(player, title, pages, { byOpening });
};

const OLD_JOURNAL = 'rs:old_journal';
const MOONCLAN_MANUAL = 'rs:moonclan_manual';

/** The journal in the Underground Pass, which takes a moment to make out (Lost City 377's old_journal.rs2). */
const readOldJournal: itemInteractionActionHandler = async details => {
    const { player } = details;
    try {
        player.sendMessage('The journal is old and worn.');
        await player.delayManager.scriptDelay(2);
        player.sendMessage('It reads...');
        await player.delayManager.scriptDelay(2);
    } catch {
        return;
    }
    readBook(details);
};

const readMoonclanManual: itemInteractionActionHandler = async details => {
    if (await dialogue([details.player], [player => [Mood.confused, 'Hmmm, seems some of the words are missing from this book...']])) {
        readBook(details);
    }
};

/** The recipe Shantay drops: the OSRS wiki's Transcript:Scrumpled paper, the missing space its own. */
const readRecipe: itemInteractionActionHandler = async ({ player }) => {
    const paper = gameId(SCRUMPLED_PAPER);
    await dialogue(
        [player],
        [
            item => [
                paper,
                `*** Delicious Ugthanki Kebab *** Ingredients: Cooked Ugthanki meat, Flour, Water, Onion, Tomato. The Ugthanki meat should be nicely grilled.`,
            ],
            item => [
                paper,
                `Next take the flour and water and make some Pitta Bread. You'll need a range to do this.Take an onion and chop it into a bowl. Take a tomato and chop it into the onion mixture.`,
            ],
            item => [
                paper,
                `Chop the meat into the Onion and Tomato mixture. Finally fill the pitta bread with the Ugthanki, Onion and Tomato mixture to make your delicious Ugthanki Kebab.`,
            ],
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:books',
    hooks: [
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: ABYSSAL_BOOK, options: 'read', handler: readAbyssalBook },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: SECURITY_BOOK, options: 'read', handler: readSecurityBook },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: Object.keys(RECIPE_BOOKS),
            options: 'read',
            handler: readRecipeBook,
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: Object.keys(books).filter(key => key.startsWith('rs:') && ![OLD_JOURNAL, MOONCLAN_MANUAL].includes(key)),
            options: 'read',
            handler: readBook,
        },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: OLD_JOURNAL, options: 'read', handler: readOldJournal },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: MOONCLAN_MANUAL, options: 'read', handler: readMoonclanManual },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: SCRUMPLED_PAPER, options: 'read', handler: readRecipe },
        { type: 'widget_interaction', widgetIds: BOOK_INTERFACE, childIds: [PREVIOUS_PAGE, NEXT_PAGE], handler: turnPage },
        indexedBookHook,
    ],
};

export default plugin;
