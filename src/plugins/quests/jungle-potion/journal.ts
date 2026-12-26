import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { HERBS, type HerbName, Stage, carries, foundAt } from './stages';

/**
 * Lost City 377's junglepotion_journal.rs2, line for line. Six of its pages lie on this disk (research/clones/quest-journals/quest_junglepotion):
 * the first, the moss and the purse still to be picked, all given, and the end; the first, the purse and the end from films of the older game, and
 * Old School's of 2024 has the same words.
 *
 * UNVERIFIED (CQ-107): the pages of the other stages, by Lost City alone. Its films (7kvq61b6Vvc and those it names) would settle them.
 */
const ASKED = done("I spoke to Trufitus, he needs to commune with the\ngods, he's asked me to help him by collecting herbs.");

interface Pages {
    /** What was given before, struck through. */
    given?: string;
    /** Whether that is said again once this herb is found, and a line left empty after it. */
    keptWhenFound: 'no' | 'close' | 'apart';
    /** As it is written of the picking, and of the giving. */
    picked: string;
    toGive: string;
}
// Snakeweed in one word where it is picked, "Rogue Purse" where it is given: so on the films Lost City names
const PAGES: Record<HerbName, Pages> = {
    snakeWeed: { keptWhenFound: 'no', picked: 'Snakeweed', toGive: 'Snake Weed' },
    ardrigal: { given: "I've given Snakeweed to Trufitus.", keptWhenFound: 'close', picked: 'Ardrigal', toGive: 'Ardrigal' },
    sitoFoil: { given: "I've given Snakeweed and Ardrigal to Trufitus.", keptWhenFound: 'close', picked: 'Sito Foil', toGive: 'Sito Foil' },
    volenciaMoss: {
        given: "I've given Snakeweed, Ardrigal and Sito Foil\nto Trufitus.",
        keptWhenFound: 'apart',
        picked: 'Volencia Moss',
        toGive: 'Volencia Moss',
    },
    roguesPurse: {
        given: "I've given Snakeweed, Ardrigal, Sito Foil\nand Volencia Moss to Trufitus.",
        keptWhenFound: 'apart',
        picked: 'Rogues Purse',
        toGive: 'Rogue Purse',
    },
};

const toPick = ({ given, picked }: Pages): string =>
    journal(ASKED, '', ...(given ? [done(given), ''] : []), `I need to pick some fresh ${red(picked)} for ${red('Trufitus')}.`);

const toGive = ({ given, keptWhenFound, picked, toGive: name }: Pages): string =>
    journal(
        ASKED,
        '',
        ...(given ? [done(given), ...(keptWhenFound === 'apart' ? [''] : [])] : []),
        done(`I picked some fresh ${picked} for Trufitus.`),
        '',
        `I need to give the ${red(name)} to ${red('Trufitus')}.`,
    );

/** Lost City leaves the page without a word of what to do while the snake weed is not identified yet. */
const found =
    (name: HerbName) =>
    (player: Player): string => {
        if (carries(player, HERBS[name].itemKey)) {
            return toGive(PAGES[name]);
        }
        return name === 'snakeWeed' && carries(player, HERBS.snakeWeed.unidentified) ? ASKED : toPick(PAGES[name]);
    };

const herbPages: QuestJournalHandler = Object.fromEntries(
    (Object.keys(HERBS) as HerbName[]).flatMap(name => [
        [HERBS[name].wantedAt, toPick(PAGES[name])],
        [foundAt(HERBS[name]), found(name)],
    ]),
);

export const JUNGLE_POTION_JOURNAL: QuestJournalHandler = {
    ...herbPages,
    [Stage.notStarted]: `I can start this quest by speaking to ${red('Trufitus Shakaya')}\nwho lives in the main hut in ${red('Tai Bwo Wannai')}\nvillage on the island of ${red('Karamja.')}`,
    // No space after the comma, and "moss" and "purse" small: the picture
    [Stage.givenAll]: journal(
        ASKED,
        '',
        done('I have given Trufitus Snakeweed, Ardrigal,\nSito Foil,Volencia moss and Rogues purse.'),
        '',
        done('Trufitus needs to commune with the gods.'),
        '',
        `I should speak to ${red('Trufitus')}.`,
    ),
    complete: journal(
        done(
            'Trufitus Shakaya of the Tai Bwo Wannai village needed\nsome jungle herbs in order to make a potion which would\nhelp him commune with the gods. I collected five lots\nof jungle herbs for him and he was able to\ncommune with the gods.',
        ),
        '',
        done('As a reward he showed me some herblore techniques.'),
        '',
        QUEST_COMPLETE,
    ),
};
