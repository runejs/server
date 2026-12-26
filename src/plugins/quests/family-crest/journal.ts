import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { PERFECT_NECKLACE, PERFECT_RING, Stage, carries } from './stages';

/**
 * Lost City 377's crest_journal.rs2, line for line: it has each page from a film, by its second.
 *
 * UNVERIFIED (CQ-105): none of those films is on this disk, nor any other of the pages. Any of them would settle its page.
 */
const agreed = done("I have agreed to restore Dimintheis' family crest to him.");
const foundCaleb = done(
    "I found Caleb working as a Chef in Catherby and told him of\nmy Quest for his father to restore his Family Crest.\nI discovered the Crest had been split into three with each\nof Dimintheis' three sons taking a piece each.",
);
const gaveFish = done('I gave Caleb the Swordfish, Bass, Tuna, Salmon and Shrimp\nhe needed for his salad in return for his crest piece.');
const foundAvan = done('I found Avan by some gold rocks North of Al-Kharid.');
const gaveJewelry = done("Avan gave me his crest piece in return for a ruby ring and\nruby necklace made of high quality 'perfect gold'.");
const foundJohnathon = done(
    'I found Johnathan looking very ill at the Jolly Boar Inn.\nHe soon recovered when I used an antipoison potion on\nhim.',
);

const upToCaleb = [agreed, foundCaleb, gaveFish];
const upToAvan = [...upToCaleb, foundAvan];
const upToJohnathon = [...upToAvan, gaveJewelry];

/** Each thing he wants, struck through while it is carried. */
const wanted = (player: Player, item: string, has: string, wants: string): string => (carries(player, item) ? done(has) : wants);

const fish = (player: Player): string[] =>
    (
        [
            ['rs:tuna', 'Tuna'],
            ['rs:bass', 'Bass'],
            ['rs:salmon', 'Salmon'],
            ['rs:shrimps', 'Shrimp'],
            ['rs:swordfish', 'Swordfish'],
        ] as const
    ).map(([item, name]) => wanted(player, item, `I have cooked ${name} with me`, red(`one cooked ${name}`)));

export const FAMILY_CREST_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Dimintheis')} in ${red('East\nVarrock')}`,
        'To complete this quest I need:',
        red('Level 40 Mining'),
        red('Level 40 Crafting'),
        red('Level 40 Smithing'),
        red('Level 59 Magic'),
        `I also need to be able to defeat a ${red('level 170 Demon')}`,
    ),
    [Stage.spokenToDimintheis]: journal(
        agreed,
        `I need to find his son ${red('Caleb')}. The last Dimintheis heard of\nhim he was a great ${red('chef')} beyond ${red('White Wolf Mountain')}`,
    ),
    [Stage.spokenToCaleb]: (player: Player) =>
        journal(agreed, foundCaleb, `${red('Caleb')} will let me have ${red('his piece')} in return for:`, ...fish(player)),
    [Stage.hasCalebsPiece]: journal(...upToCaleb, `I have ${red('one')} crest piece, I need to find the other ${red('two')}`),
    [Stage.toldOfAvan]: journal(
        ...upToCaleb,
        `${red('Caleb')} told me his brother ${red('Avan')} is on a treasure hunt in the\n${red('desert')} somewhere - I should search for him there`,
    ),
    [Stage.spokenToGemTrader]: journal(
        ...upToCaleb,
        `The ${red('Al-Kharid Gem Trader')} told me that ${red('Avan')} is wearing a\n${red('yellow cape')}, and headed into the ${red('desert')} by the ${red('scorpions')}`,
    ),
    [Stage.spokenToAvan]: journal(
        ...upToCaleb,
        `I should find a dwarf named ${red('Boot')} who lives somewhere in\n${red('the mountains')} and knows where to find ${red("'Perfect Gold'")}`,
    ),
    [Stage.spokenToBoot]: (player: Player) =>
        journal(
            ...upToAvan,
            `${red('Avan')} will give me his ${red('crest piece')} if I can bring him a ${red('ruby\nring')} and ${red('ruby necklace')} made from ${red("'perfect gold'")}`,
            `${red('Boot')} told me ${red("'perfect gold'")} can be found ${red('underground')}\nsomewhere ${red('East')} of ${red('Ardougne')}, but is difficult to get to`,
            wanted(
                player,
                PERFECT_RING,
                "I have a ruby ring made of 'perfect gold' with me",
                `I need to make a ${red('ruby ring')} made of ${red("'perfect gold'")}`,
            ),
            wanted(
                player,
                PERFECT_NECKLACE,
                "I have a ruby necklace made of 'perfect gold' with me",
                `I need to make a ${red('ruby necklace')} made of ${red("'perfect gold'")}`,
            ),
        ),
    [Stage.hasAvansPiece]: journal(
        ...upToJohnathon,
        `The ${red('final crest')} piece is with their brother ${red('Johnathon')} who is\na magical demon hunter at a ${red('tavern')} near the ${red('wilderness')}`,
    ),
    [Stage.spokenToJohnathon]: journal(...upToJohnathon, `I found ${red('Johnathon')} looking very ill at the ${red('Jolly Boar Inn')}`),
    [Stage.curedJohnathon]: journal(
        ...upToJohnathon,
        foundJohnathon,
        `${red('Johnathon')} lost his piece of the family crest to a demon\nnamed ${red('Chronozon')} under the ${red('Air Obelisk')} in the ${red('Wilderness')}`,
        `${red('Chronozon')} is very powerful. I need to hit him with each of\nthe ${red('four spells of death')} before he can be defeated`,
    ),
    complete: journal(
        ...upToJohnathon,
        foundJohnathon,
        done(
            'I took all three pieces of the crest back to Dimintheis in\nVarrock. As a reward Dimintheis gave me some magical\ngauntlets that could be enchanted by his sons to give\nthem bonuses in specific skills, and would always return\nto Dimintheis for me to reclaim if I ever lost them',
        ),
        '',
        QUEST_COMPLETE,
    ),
};
