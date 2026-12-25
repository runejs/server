import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { QUEST_ID, QUEST_POINTS_NEEDED, Stage } from './stages';

/**
 * As two videos of 2007 show it, line for line, until the plan is heard: 1Z7QAs_ydIY (1 August, 2:10, 4:27 and 4:56) and
 * vNPISjaWfvQ (23 November, 0:33). The last two pages are 2009scape's BlackKnightsFortress journal's and Lost City 377's,
 * which agree but for where the reward is claimed: Falador Castle, 2009scape's.
 */

const investigated = done(`Sir Amik Varze asked me to investigate the Black Knights'\nFortress. I sneaked inside disguised as a Guard.`);
const eavesdropped = (canBe: 'can be' | 'could be'): string =>
    `I eavesdropped on a Witch and the Black Knight Captain\nand discovered that their invincibility potion ${canBe}\ndestroyed with a normal`;
/** "Could" once it has been: RVpmQL_ZljY, 12 March 2013, at 5:50, with "can" before that at 7:57 and 8:50. */
const overheard = done(`${eavesdropped('could be')} cabbage.`);

const askedToInvestigate = `${red('Sir Amik Varze')} has asked me to investigate the ${red("Black\nKnights' Fortress")} which is located on ${red('Ice Mountain.')}`;
const needDisguise = `I need to disguise myself to gain entry to the ${red("Black\nKnights' Fortress.")}`;

/** Under way: the disguise is not mentioned until a guard has turned the player away at the fortress's door. */
export const startedJournal = (turnedAway: boolean): string =>
    turnedAway ? journal(askedToInvestigate, needDisguise) : journal(askedToInvestigate);

/** The quest not started: struck through, the quest points once the player has them. */
export const notStartedJournal = (questPoints: number): string =>
    journal(
        `I can start this quest by speaking to ${red('Sir Amik Varze')} at the\n${red("White Knights' Castle")} in ${red('Falador')}`,
        questPoints >= QUEST_POINTS_NEEDED
            ? done(`I have a total of at least ${QUEST_POINTS_NEEDED} Quest Points`)
            : `I need a total of at least ${red(String(QUEST_POINTS_NEEDED))} Quest Points`,
        `I would have an advantage if I could fight ${red('Level 33 Knights')}\nand if I had a smithing level of ${red('26')}`,
    );

export const BLACK_KNIGHTS_FORTRESS_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) => notStartedJournal(player.getQuestPoints()),
    [Stage.started]: (player: Player) => startedJournal(player.getQuest(QUEST_ID).metadata.turnedAway === true),
    [Stage.heardPlan]: journal(investigated, `${eavesdropped('can be')} ${red('cabbage.')}`),
    [Stage.sabotaged]: journal(
        investigated,
        overheard,
        `Now that I have sabotaged the witch's potion, I can claim\nmy ${red('reward')} from ${red('Sir Amik Varze')} in ${red('Falador Castle.')}`,
    ),
    complete: journal(
        investigated,
        overheard,
        done(`I found a cabbage, and used it to destroy the potion, then\nclaimed my reward for a job well done.`),
        '',
        QUEST_COMPLETE,
        red('Reward:'),
        '3 Quest Points',
        '2500gp',
    ),
};
