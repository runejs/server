import type { Player } from '@engine/world/actor/player/player';

/**
 * The books a house's bookcase holds, all bookcases the same ones, in the order and under the names it lists them by: the RuneScape wiki's page "Bookcase" of
 * 8 December 2006 and of August 2007 and the OSRS wiki's "Books" of 2 May 2018; 35 of the 50 are named by pages of October 2006
 * (plans/server/review/house-bookcases.md).
 *
 * "All books can be stored in the bookcase, as long as you have completed the quest in which they are used" (8 December 2006): so with `quest`, once that is
 * done. Of the others "Players only have these books if obtained during the game" (August 2007): `from: 'once had'`. The guide to building and the book of games
 * are the house's own: `from: 'the start'`.
 */
export type ShelfBook = { called: string; book: string } & ({ quest: string } | { from: 'the start' | 'once had' });

export const SHELF: ShelfBook[] = [
    { called: 'Guide to Construction', book: 'rs:construction_guide', from: 'the start' },
    { called: "Party Pete's Bumper Book of Games", book: 'rs:game_book', from: 'the start' },
    { called: 'RuneScape Account Security', book: 'rs:security_book', from: 'once had' },
    { called: 'Stronghold of Security - Notes', book: 'rs:stronghold_notes', from: 'once had' },
    { called: 'Abyssal Research Notes', book: 'rs:abyssal_book', from: 'once had' },
    { called: "Gianne's Cook Book", book: 'rs:gianne_s_cook_book', from: 'once had' },
    { called: 'The Blurberry Cocktail Guide', book: 'rs:cocktail_guide', from: 'once had' },
    { called: "Witch's Diary", book: 'rs:diary', quest: 'rs:witchs_house' },
    { called: 'Dwarf Multicannon Manual', book: 'rs:instruction_manual', from: 'once had' },
    { called: 'Chemistry book from the Dig Site library', book: 'rs:book_on_chemicals', quest: 'rs:digsite_quest' },
    { called: 'Book of the Elemental Shield', book: 'rs:battered_book', from: 'once had' },
    { called: "Notes from Varmen's expedition to Uzer", book: 'rs:varmen_s_notes', quest: 'rs:the_golem' },
    { called: 'A History of the Goblin Race', book: 'rs:goblin_symbol_book', quest: 'rs:the_lost_tribe' },
    { called: 'Four Diamonds translation', book: 'rs:translation', quest: 'rs:desert_treasure' },
    { called: 'Gnome-English Translation Dictionary', book: 'rs:translation_book', quest: 'rs:the_grand_tree' },
    { called: "Glough's Journal", book: 'rs:glough_s_journal', quest: 'rs:the_grand_tree' },
    { called: "Jossik's Diary (from the Lighthouse)", book: 'rs:journal:3845', quest: 'rs:horror_from_the_deep' },
    { called: 'Ancient Diary (from the Lighthouse)', book: 'rs:diary:3846', quest: 'rs:horror_from_the_deep' },
    { called: 'Lighthouse Manual', book: 'rs:manual', quest: 'rs:horror_from_the_deep' },
    { called: "Shaman's Tome", book: 'rs:shamans_tome', quest: 'rs:legends_quest' },
    { called: 'Book of Binding', book: 'rs:book_of_binding', quest: 'rs:legends_quest' },
    { called: 'Managing Thine Kingdom for Noobes', book: 'rs:ghrim_s_book', quest: 'rs:throne_of_miscellania' },
    { called: 'Astronomy Book', book: 'rs:astrology_book', quest: 'rs:observatory_quest' },
    { called: 'The Journal of Randas', book: 'rs:old_journal', quest: 'rs:underground_pass' },
    { called: 'The Tale of Iban', book: 'rs:history_of_iban', quest: 'rs:underground_pass' },
    { called: "Big Book o' Bangs", book: 'rs:big_book_of_bangs', quest: 'rs:regicide' },
    { called: 'The Cadarn Lineage', book: 'rs:cadarn_lineage', quest: 'rs:roving_elves' },
    { called: 'Crystal Singing for Beginners', book: 'rs:crystal_of_seren', from: 'once had' },
    { called: 'Diary of Herbi Flax', book: 'rs:diary:3395', quest: 'rs:shades_of_mortton' },
    { called: 'The Shield of Arrav', book: 'rs:book', quest: 'rs:shield_of_arrav' },
    { called: 'Tourist Guide to Ardougne', book: 'rs:guide_book', from: 'once had' },
    { called: 'Book on Baxtorian (The Missing Relics)', book: 'rs:book_on_baxtorian', quest: 'rs:waterfall_quest' },
    { called: 'The Arzinian Being of Bordanzan', book: 'rs:dwarven_lore', quest: 'rs:between_a_rock' },
    { called: 'The Little Book of Embalming', book: 'rs:embalming_manual', quest: 'rs:icthlarins_little_helper' },
    { called: 'The Confession of Ellemar', book: 'rs:demonic_tome', quest: 'rs:shadow_of_the_storm' },
    { called: 'Legend of the Brothers', book: 'rs:crumbling_tome', from: 'once had' },
    { called: 'The Ratpits Manual', book: 'rs:book:6767', quest: 'rs:rat_catchers' },
    { called: 'Journal of Nissyen Edern', book: 'rs:edern_s_journal', quest: 'rs:mournings_ends_part_2' },
    { called: 'The Creation of Prifddinas', book: 'rs:prifddinas_history', from: 'once had' },
    { called: 'Exploration of the Eastern Realm', book: 'rs:eastern_discovery', from: 'once had' },
    { called: 'Settlement of the East', book: 'rs:eastern_settlement', from: 'once had' },
    { called: 'The Great Divide', book: 'rs:the_great_divide', from: 'once had' },
    { called: "Drozal's Journal", book: 'rs:journal:6755', quest: 'rs:making_history' },
    { called: 'Basics of Magic (from Lunar Isle)', book: 'rs:moonclan_manual', from: 'once had' },
    { called: 'Dionysius: A Legend in His Own Lifetime', book: 'rs:herman_s_book', quest: 'rs:swan_song' },
    { called: 'Pie Recipe Book', book: 'rs:pie_recipe_book', from: 'once had' },
    { called: "Book o' Piracy", book: 'rs:book_o_piracy', quest: 'rs:cabin_fever' },
    { called: "Brewin' Guide", book: 'rs:brewin_guide', from: 'once had' },
    // Which of the diary's five stages (7961 to 7965) it is, is for whoever builds the quest
    { called: "Armod's Burnt Diary", book: 'rs:burnt_diary', quest: 'rs:royal_trouble' },
    { called: 'Mage Training Arena Lore Book', book: 'rs:arena_book', from: 'once had' },
];

const REMEMBERED = new Set(SHELF.flatMap(entry => ('from' in entry && entry.from === 'once had' ? [entry.book] : [])));

const hadBy = (player: Player): string[] => player.savedMetadata.booksHad ?? [];

/** Remembers that the player has had this, if it is a book the shelf then has for them. */
export const rememberBook = (player: Player, book: string): void => {
    if (REMEMBERED.has(book) && !hadBy(player).includes(book)) {
        player.savedMetadata.booksHad = [...hadBy(player), book];
    }
};

const isOnShelf = (player: Player, entry: ShelfBook): boolean =>
    'quest' in entry ? player.hasQuestRequirement(entry.quest) : entry.from === 'the start' || hadBy(player).includes(entry.book);

/** What the shelves of a house hold for this player. */
export const shelfOf = (player: Player): ShelfBook[] => SHELF.filter(entry => isOnShelf(player, entry));
