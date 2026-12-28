import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { takePrayerPoints } from '@plugins/combat/prayer/prayers';
import { setPickupRule } from '@plugins/items/item-rules';
import { waitsThere } from '@plugins/quests/waits-there';
import { type HorrorState, ownsAnywhere, stateOf, update } from './stages';

/**
 * The prayer books of the three gods: a damaged one for the casket, four torn pages to mend each, and a whole one that blesses symbols:
 * horror_godbook.rs2. What is preached from them is with the other books (god-books.plugin.ts).
 */
export const GODS = ['Saradomin', 'Zamorak', 'Guthix'] as const;
export type God = (typeof GODS)[number];
interface Book {
    damaged: string;
    whole: string;
    pages: string[];
    /** By which Jossik knows it, by which it is spoken of on the ground, and what it blesses. */
    called: string;
    named: string;
    blesses: string;
    preaches: number;
}
const pagesOf = (god: string): string[] => [1, 2, 3, 4].map(page => `rs:${god}_page_${page}`);
const BOOKS: Record<God, Book> = {
    Saradomin: {
        damaged: 'rs:damaged_book',
        whole: 'rs:holy_book',
        pages: pagesOf('saradomin'),
        called: 'a Holy Book of Saradomin',
        named: 'holy book',
        blesses: 'holy symbols',
        preaches: 1335,
    },
    Zamorak: {
        damaged: 'rs:damaged_book:3841',
        whole: 'rs:unholy_book',
        pages: pagesOf('zamorak'),
        called: 'an Unholy Book of Zamorak',
        named: 'unholy book',
        blesses: 'unholy symbols',
        preaches: 1336,
    },
    Guthix: {
        damaged: 'rs:damaged_book:3843',
        whole: 'rs:book_of_balance',
        pages: pagesOf('guthix'),
        called: "Guthix's Book of Balance",
        named: 'book of balance',
        blesses: 'unblessed holy symbols',
        preaches: 1337,
    },
};
export const bookOf = (god: God): Book => BOOKS[god];
export const DAMAGED = GODS.map(god => BOOKS[god].damaged);
export const WHOLE = GODS.map(god => BOOKS[god].whole);
export const PAGES = GODS.flatMap(god => BOOKS[god].pages);

const godOf = (itemId: number): God | undefined =>
    GODS.find(god => [BOOKS[god].damaged, BOOKS[god].whole].some(key => gameId(key) === itemId));

/** Which books they have been given, and the pages put into each. */
const booksOf = (player: Player): NonNullable<HorrorState['books']> => stateOf(player).books ?? {};
export const hasClaimed = (player: Player, god: God): boolean => booksOf(player)[god] !== undefined;
export const isWhole = (player: Player, god: God): boolean => booksOf(player)[god]?.length === BOOKS[god].pages.length;
export const hasBook = (player: Player, god: God): boolean =>
    ownsAnywhere(player, BOOKS[god].damaged) || ownsAnywhere(player, BOOKS[god].whole);
export const claim = (player: Player, god: God): void => {
    update(player, { books: { ...booksOf(player), [god]: [] } });
    player.giveItem(BOOKS[god].damaged);
};

/** Either way round: the page, and the book it is put into. */
const eachOf = ({ usedItem, usedWithItem, usedSlot, usedWithSlot }: ItemOnItemAction, keys: string[]) => {
    const isUsed = keys.some(key => gameId(key) === usedItem.itemId);
    return isUsed
        ? { one: { item: usedItem, slot: usedSlot }, other: { item: usedWithItem, slot: usedWithSlot } }
        : { one: { item: usedWithItem, slot: usedWithSlot }, other: { item: usedItem, slot: usedSlot } };
};

export const addsPage = (action: ItemOnItemAction): void => {
    const { player } = action;
    const { one: page, other: book } = eachOf(action, PAGES);
    const god = godOf(book.item.itemId);
    if (!god) {
        return;
    }
    const { pages, damaged, whole, blesses } = BOOKS[god];
    const place = pages.findIndex(key => gameId(key) === page.item.itemId);
    if (place === -1) {
        player.sendMessage('This page does not appear to come from this book.');
        return;
    }
    const added = booksOf(player)[god] ?? [];
    if (added.includes(place)) {
        player.sendMessage('You have already added this page to the book.');
        return;
    }
    update(player, { books: { ...booksOf(player), [god]: [...added, place] } });
    player.inventory.remove(page.slot);
    player.sendMessage('You add the page to the book...');
    if (isWhole(player, god) && gameId(damaged) === book.item.itemId) {
        player.inventory.set(book.slot, { itemId: gameId(whole), amount: 1 });
        player.sendMessage('The book is now complete!');
        player.sendMessage(`You can now use it to bless ${blesses}!`);
    }
};

/** A strung symbol, whose it is, and what it becomes: a star of Saradomin's, a snake of Zamorak's, and Guthix's book does for both. */
const SYMBOLS: Record<string, { god: God; blessed: string; line: string }> = {
    'rs:unblessed_symbol': { god: 'Saradomin', blessed: 'rs:holy_symbol', line: 'You bless the holy symbol.' },
    'rs:unpowered_symbol': { god: 'Zamorak', blessed: 'rs:unholy_symbol', line: 'You bless the unholy symbol.' },
};
export const UNBLESSED = Object.keys(SYMBOLS);
const PRAYER_NEEDED = 50;
const HOLDS_FOR = 2;
/** So many points and a share of the level; Guthix's takes twice as much. */
const COSTS = { plain: 1, share: 0.05 };

export const blessesSymbol = async (action: ItemOnItemAction): Promise<void> => {
    const { player } = action;
    const { one: symbol, other: book } = eachOf(action, UNBLESSED);
    const { god: whose, blessed, line } = SYMBOLS[UNBLESSED.find(key => gameId(key) === symbol.item.itemId)!];
    const god = godOf(book.item.itemId);
    if (!god) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    const isDamaged = gameId(BOOKS[god].damaged) === book.item.itemId;
    if (god !== whose && god !== 'Guthix') {
        player.sendMessage(isDamaged ? NOTHING_INTERESTING : 'You cannot bless that symbol with this book.');
        return;
    }
    if (isDamaged) {
        player.sendMessage('You cannot bless symbols with an incomplete book.');
        return;
    }
    const { prayer } = player.skills;
    if (prayer.levelForExp < PRAYER_NEEDED) {
        player.sendMessage('You need a Prayer level of 50 to bless the symbol.');
        return;
    }
    if (prayer.level === 0) {
        player.sendMessage('You have run out of prayer points.');
        return;
    }
    player.playAnimation(BOOKS[god].preaches);
    if (!(await waitsThere(player, HOLDS_FOR)) || player.inventory.items[symbol.slot]?.itemId !== symbol.item.itemId) {
        return;
    }
    player.inventory.set(symbol.slot, { itemId: gameId(blessed), amount: 1 });
    const times = god === 'Guthix' ? 2 : 1;
    takePrayerPoints(player, times * COSTS.plain + Math.floor(prayer.levelForExp * times * COSTS.share));
    player.sendMessage(line);
};

const NTH = ['first', 'second', 'third', 'fourth'];
/** UNVERIFIED (HD-17): the words, 2009scape's; none of our older sources has the option the 435 gives it. A film of it clicked would settle it. */
export const checksBook: itemInteractionActionHandler = async ({ player, itemId }) => {
    const god = godOf(itemId);
    if (!god) {
        return;
    }
    const added = booksOf(player)[god] ?? [];
    const lines = NTH.map((nth, place) => `The ${nth} page is ${added.includes(place) ? 'in the book' : 'missing'}.`);
    await dialogue([player], [text => lines.join('\n')]);
};

setPickupRule('prayer books', (player, itemId) => {
    const god = godOf(itemId);
    if (!god) {
        return undefined;
    }
    const { damaged, whole, named } = BOOKS[god];
    const isDamaged = gameId(damaged) === itemId;
    return ownsAnywhere(player, isDamaged ? damaged : whole)
        ? [`You do not need more than one ${isDamaged ? 'incomplete book' : named}.`]
        : undefined;
});
