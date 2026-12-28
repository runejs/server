import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage, hasDone, isBridgeMended } from './stages';

/**
 * Lost City 289's horror_journal.rs2.
 *
 * UNVERIFIED (HD-11): every page: none of 2006 is known. A picture of each would settle it.
 */
const gotIn = done('I repaired the bridge leading to Rellekka and got a key from Gunnjorn so I could enter the lighthouse.');
const mended = done('I managed to repair the lighthouse light with some molten glass, some swamp tar and a tinderbox.');
const foundJossik = done(
    'I found Jossik in an underground cavern, behind a strange wall where he had been attacked by some sea creatures.',
);

const ofTheLight = (player: Player): string =>
    journal(
        gotIn,
        ...(hasDone(player, 'glass') ? [done('I have fixed the lighthouse lens.')] : []),
        ...(hasDone(player, 'tar') ? [done('I have re-tarred the lighthouse torch.')] : []),
        hasDone(player, 'light')
            ? done('I have relit the lighthouse torch.')
            : `Now I need to find some way of ${red('fixing')} the ${red('lighthouse lamp')}.`,
    );

export const HORROR_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Larrissa')} at the ${red('Lighthouse')} to the ${red('North')} of the ${red('Barbarian Outpost')}.`,
        'To complete this quest I need:',
        red('Level 35 agility'),
        red('Level 13 or higher magic will be an advantage'),
        red('I must also be able to defeat strong level 100 enemies'),
    ),
    [Stage.started]: (player: Player) =>
        journal(
            'Larrissa is very worried about her boyfriend Jossik.',
            isBridgeMended(player)
                ? done('I need to repair the bridge leading to Rellekka.')
                : `I need to ${red('repair the bridge')} leading to Rellekka.`,
            hasDone(player, 'hasHadKey')
                ? 'I also need to use the key I got from Gunnjorn to enter the lighthouse.'
                : `I also need to get the ${red('lighthouse key')} from her cousin ${red('Gunnjorn')}.`,
        ),
    [Stage.entered]: ofTheLight,
    [Stage.fixing]: ofTheLight,
    [Stage.repaired]: journal(
        gotIn,
        mended,
        `I must ${red('search this place')} and find out what has happened to Larrissa's boyfriend ${red('Jossik')}!`,
    ),
    [Stage.beatenYoung]: journal(gotIn, mended, foundJossik, 'I must defeat these sea monsters to save him!'),
    complete: journal(
        done(
            'I travelled to an isolated lighthouse north of the Barbarian outpost, to find a Fremennik girl called Larrissa locked outside, and worried about her boyfriend Jossik.',
        ),
        done("I recovered a spare key from Larrissa's cousin Gunnjorn and repaired the bridge to Rellekka with some planks."),
        done(
            'After I entered the lighthouse, and repaired the lighting mechanism, I discovered a strange wall that blocked the entrance to an underground cavern, where Jossik was.',
        ),
        done('After I killed some strange sea monsters, I managed to get Jossik out of the cavern and back to the lighthouse.'),
        done('I found a strange casket on the dead body of the sea monster, which Jossik said he could tell me about.'),
        '',
        QUEST_COMPLETE,
    ),
};
