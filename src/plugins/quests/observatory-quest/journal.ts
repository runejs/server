import { gameId } from '@engine/config/item-keys';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { BRONZE, GLASS, MOULD, PLANK, PLANKS_NEEDED, Stage, stateOf } from './stages';

/**
 * Lost City 377's itgronigen_journal.rs2, which has the lines from today's two games and guesses some of their breaks; "plain wooden planks" it took
 * for later than Construction and left out.
 *
 * UNVERIFIED (MF-198): that they were so in 2006. A picture of then would settle it.
 */
const BEGINS = ['I can start this quest by talking to the professor, in the', 'Observatory reception, south-west of Ardougne.'].join('\n');
const WANTS = [
    'Seems the observatory telescope needs repairing, due to',
    'the nearby goblins. The professor wants me to help by',
    'getting the following, with the help of his assistant:',
].join('\n');

const PARTS: { item: string; amount: number; line: string }[] = [
    { item: PLANK, amount: PLANKS_NEEDED, line: '3 wooden planks' },
    { item: BRONZE, amount: 1, line: '1 bronze bar' },
    { item: GLASS, amount: 1, line: '1 molten glass' },
    { item: MOULD, amount: 1, line: '1 lens mould' },
];

/** What he asks for so far: struck through once he has it, or while it is in the pack. */
const asksFor =
    (nth: number) =>
    (player: Player): string => {
        const { item, amount, line } = PARTS[nth];
        // Of the mould both games write it without the two commas: Lost City's own note
        const comma = nth === PARTS.length - 1 ? '' : ',';
        return journal(
            done(BEGINS),
            `Seems the observatory telescope needs repairing${comma} due to\nthe nearby goblins. The ${red('professor')} wants me to help by\ngetting the following${comma} with the help of his ${red('assistant:')}`,
            '',
            ...PARTS.slice(0, nth).map(part => done(part.line)),
            player.inventory.amount(gameId(item)) < amount ? red(line) : done(line),
        );
    };

const hasAll = journal(done(BEGINS), done(WANTS), '', ...PARTS.map(({ line }) => done(line)));
const madeLens = journal(
    hasAll,
    done(
        [
            'The professor was pleased to have all the pieces needed',
            "to fix the telescope. Apparently, the professor's last",
            'attempt at Crafting ended in disaster. So, he wants me to',
            'create the lens by using the molten glass with the mould.',
            'Fine by me!',
        ].join('\n'),
    ),
);
const sawStars = journal(
    madeLens,
    done(
        [
            'The professor has eagerly gone ahead to the Observatory.',
            'He wants me to meet him there by travelling through the',
            'dungeon below it. I hope I get to look through the',
            'telescope!',
        ].join('\n'),
    ),
    QUEST_COMPLETE,
);
const SEE_ASSISTANT = 'I should probably see what the assistant thinks of all this.\nHe should be pleased.';

export const OBSERVATORY_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: `I can start this quest by talking to the ${red('professor')}, in the\n${red('Observatory reception, south-west of Ardougne.')}`,
    [Stage.needsPlanks]: asksFor(0),
    [Stage.needsBronze]: asksFor(1),
    [Stage.needsGlass]: asksFor(2),
    [Stage.needsMould]: asksFor(3),
    [Stage.needsLens]: journal(
        hasAll,
        `The ${red('professor')} was pleased to have all the pieces needed\nto fix the telescope. Apparently, the professor's last\nattempt at Crafting ended in disaster. So, he wants me to\ncreate the ${red('lens')} by using the ${red('molten glass')} with the ${red('mould.')}\nFine by me!`,
    ),
    [Stage.mayLook]: journal(
        madeLens,
        `The ${red('professor')} has gone ahead to the ${red('Observatory.')} He\nwants me to meet him there by travelling through the\n${red('dungeon')} below it.`,
    ),
    complete: (player: Player): string =>
        stateOf(player).hadWine
            ? journal(
                  sawStars,
                  done(
                      `${SEE_ASSISTANT}\nI had a word with the professor's assistant and he gave me\nsome wine! What a pleasant chap. He also mentioned about\nScorpius and a grave - most cryptic indeed!`,
                  ),
              )
            : journal(sawStars, `I should probably see what the ${red('assistant')} thinks of all this.\nHe should be pleased.`),
};
