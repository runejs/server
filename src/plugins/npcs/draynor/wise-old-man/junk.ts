import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { stateOf } from '@plugins/quests/dragon-slayer/stages';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What the Wise Old Man finds in a bank or a pack that is of no use any more. Since 6 June 2005 he helps people "identify a few useless items from old quests" (Jagex); by RuneScape's
 * wiki of 22 October 2006 he searches a bank "for unneeded non-members quest items". So only the free quests' things are here; the members' in today's list came with patches
 * of 2014 and 2016. His words for each are RuneScape's (Wise Old Man/Item cleanup), what he looks for is both games'; that there is no junk in
 * a bank is the server of 2009's, that there is none in a pack RuneScape's.
 *
 * UNVERIFIED (RT-4): how he went about it in 2006, before either game had its window for this. RULED: he names what he finds, one thing after another, and takes NOTHING: whether
 * he took the things, or asked first, nobody knows. A film of him at somebody's bank would settle it.
 */
export type Place = 'bank' | 'inventory';
interface Junk {
    items: string[];
    /** Useless once this quest is done; his own books are, always. */
    quest?: string;
    says: string | ((player: Player, place: Place) => string);
}

export const JUNK: Junk[] = [
    {
        items: ['rs:strange_book', 'rs:book_of_folklore', 'rs:book_on_chickens'],
        says: (_, place) => `That's my book! What's it doing in your ${place}?`,
    },
    {
        items: ['rs:silverlight_key', 'rs:silverlight_key:2400', 'rs:silverlight_key:2401'],
        quest: 'rs:demon_slayer',
        says: "You've killed Delrith, so you don't need any of the little grey keys that you collected to get Silverlight.",
    },
    {
        items: ['rs:map_part', 'rs:map_part:1536', 'rs:map_part:1537', 'rs:crandor_map'],
        quest: 'rs:dragon_slayer',
        says: player =>
            stateOf(player).knowsTheWall
                ? "You've opened a secret passageway to Crandor Island, so you won't need the map that showed you how to get there by sea."
                : "Ned knows the way to Crandor now, so you don't need the map any more. Also, if you go there, look around for secret passages. There might be another way to get back to Crandor.",
    },
    {
        items: ['rs:key:1543', 'rs:key:1544', 'rs:key:1545', 'rs:key:1546', 'rs:key:1547', 'rs:key:1548'],
        quest: 'rs:dragon_slayer',
        says: "The coloured keys from Melzar's maze are very pretty, but you don't really need to keep them. If you ever go there again, the creatures in the maze will drop more coloured keys for you.",
    },
    {
        items: ['rs:maze_key'],
        quest: 'rs:dragon_slayer',
        says: "You don't really need to keep the key to Melzar's Maze. If you ever go there again, you can ask for a new one from the Guildmaster of the Champions' Guild.",
    },
    {
        items: ['rs:pressure_gauge'],
        quest: 'rs:ernest_the_chicken',
        says: "Since you've already helped to repair Professor Oddenstein's machine, you can get rid of the pressure gauge.",
    },
    {
        items: ['rs:fish_food', 'rs:poisoned_fish_food'],
        quest: 'rs:ernest_the_chicken',
        says: (_, place) => `You really don't need to keep fish food in your ${place}.`,
    },
    {
        items: ['rs:key'],
        quest: 'rs:ernest_the_chicken',
        says: 'The little key that opens a closet in Draynor Manor? I think you can afford to get rid of it.',
    },
    { items: ['rs:rubber_tube'], quest: 'rs:ernest_the_chicken', says: "You aren't going to need that rubber tube again." },
    { items: ['rs:oil_can'], quest: 'rs:ernest_the_chicken', says: 'No need to keep that oil can.' },
    {
        items: ['rs:portrait'],
        quest: 'rs:the_knights_sword',
        says: "That's a nice picture of Sir Vyvin, but you don't really need it.",
    },
    {
        items: ['rs:blurite_ore'],
        quest: 'rs:the_knights_sword',
        says: "Blurite ore's handy for making ceremonial swords, but you've already done that quest. Members can make crossbows and bolts out of it, but it has no other use.",
    },
    {
        items: ['rs:blurite_sword'],
        quest: 'rs:the_knights_sword',
        says: "You don't really need a copy of Sir Vyvin's sword, although it's a fairly nice weapon.",
    },
    {
        items: ['rs:chest_key'],
        quest: 'rs:pirates_treasure',
        says: "I see you've got the key to One-Eyed Hector's chest. That's not much use to you.",
    },
    {
        items: ['rs:pirate_message'],
        quest: 'rs:pirates_treasure',
        says: "You've already found the pirate's treasure, so you can get rid of the pirate's message.",
    },
    {
        items: ['rs:casket:7956'],
        quest: 'rs:pirates_treasure',
        says: "You've already found the pirate's treasure, so you can get rid of the pirate's casket.",
    },
    {
        items: ['rs:white_apron:7957'],
        quest: 'rs:pirates_treasure',
        says: "You've already found the pirate's treasure, so you can get rid of the pirate's apron.",
    },
    {
        items: ['rs:bronze_key'],
        quest: 'rs:prince_ali_rescue',
        says: "You aren't going to need to get back into Prince Ali's cell.",
    },
    { items: ['rs:wig', 'rs:wig:2421'], quest: 'rs:prince_ali_rescue', says: "You don't need a wig. Your head looks fine." },
    {
        items: ['rs:key_print'],
        quest: 'rs:prince_ali_rescue',
        says: "I can't imagine why you've kept the imprint of Lady Keli's key.",
    },
    {
        items: ['rs:paste'],
        quest: 'rs:prince_ali_rescue',
        says: "If you want to change your appearance, go to the Makeover Mage. You don't need this skin paste.",
    },
    {
        items: ['rs:ghosts_skull'],
        quest: 'rs:the_restless_ghost',
        says: "I suggest you get rid of the skull. It's unhygienic.",
    },
    {
        items: ['rs:message'],
        quest: 'rs:romeo_and_juliet',
        says: "You have a message from Juliet to Romeo. There's no point in keeping that now that they've split up.",
    },
    {
        items: ['rs:cadava_potion'],
        quest: 'rs:romeo_and_juliet',
        says: "A potion made from cadava berries? There's not much you can do with one of those.",
    },
    {
        items: ['rs:cadava_berries'],
        quest: 'rs:romeo_and_juliet',
        says: "If you get rid of those cadava berries, you'll still be able to pick more near Varrock, and you'll save bank space.",
    },
    {
        items: ['rs:research_package'],
        quest: 'rs:rune_mysteries',
        says: "Sedridor's research into the mysteries of the runes is very interesting, but you don't need it.",
    },
    {
        items: ['rs:notes'],
        quest: 'rs:rune_mysteries',
        says: "Aubury's notes won't be of any further use to you. You can't even read them!",
    },
    {
        items: ['rs:scroll'],
        quest: 'rs:shield_of_arrav',
        says: "You won't need Jonny the Beard's intelligence report now that you've found the Shield of Arrav.",
    },
    {
        items: ['rs:broken_shield', 'rs:broken_shield:765'],
        quest: 'rs:shield_of_arrav',
        says: "You don't need to keep bits of the Shield of Arrav now that you've completed that quest.",
    },
    {
        items: ['rs:certificate'],
        quest: 'rs:shield_of_arrav',
        says: "You can get rid of the little certificate from the Museum of Varrock. You've already been rewarded for taking one to the King.",
    },
    {
        items: ['rs:stake'],
        quest: 'rs:vampire_slayer',
        says: "Now that you've slain Count Draynor, you don't need that stake. It's not much use against other vampires.",
    },
    { items: ['rs:rats_tail'], quest: 'rs:witchs_potion', says: "Ugh... A rat's tail! Get rid of it!" },
    {
        items: ['rs:dossier'],
        quest: 'rs:black_knights_fortress',
        says: "You don't need to keep the dossier from the White Knight.",
    },
];

/** What he has to say of what is there. */
export const findsJunk = (player: Player, place: Place): string[] =>
    JUNK.filter(
        ({ items, quest }) =>
            (!quest || questProgressOf(player, quest) === 'complete') &&
            items.some(key => (place === 'bank' ? player.bank : player.inventory).has(gameId(key))),
    ).map(({ says }) => (typeof says === 'string' ? says : says(player, place)));

const NOTHING: Record<Place, string> = {
    bank: 'You seem to have no junk in your bank, sorry.',
    inventory: "There doesn't seem to be any junk in your inventory at all.",
};

export const looksThrough = (player: Player, place: Place): DialogueTree => {
    const found = findsJunk(player, place);
    return [
        man => [Mood.neutral, "Certainly, but I should warn you that I don't know about all items."],
        ...(found.length > 0 ? found : [NOTHING[place]]).map(words => man => [Mood.neutral, words]),
    ];
};
