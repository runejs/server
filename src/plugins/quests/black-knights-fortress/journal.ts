import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { QUEST_POINTS_NEEDED, Stage } from './stages';

/**
 * Lost City 377's blackknight_journal.rs2 (its stages from 2007 recordings and OSRS, so the rework's), with the two
 * lines 2009scape's BlackKnightsFortress journal has that it lacks: the disguise the player needs once started, and
 * Falador Castle as where the reward is claimed. @dre@ is red here and @str@ struck through, its hand-broken lines
 * joined into paragraphs the journal wraps itself, its blank line an empty paragraph.
 */

const investigated = done(`Sir Amik Varze asked me to investigate the Black Knights' Fortress. I sneaked inside disguised as a Guard.`);
const eavesdropped = `I eavesdropped on a Witch and the Black Knight Captain and discovered that their invincibility potion can be destroyed with a normal`;

/** The quest not started: struck through, the quest points once the player has them. */
export const notStartedJournal = (questPoints: number): string =>
    journal(
        `I can start this quest by speaking to ${red('Sir Amik Varze')} at the ${red("White Knights' Castle")} in ${red('Falador.')}`,
        questPoints >= QUEST_POINTS_NEEDED
            ? done(`I have a total of at least ${QUEST_POINTS_NEEDED} Quest Points`)
            : `I need a total of at least ${red(String(QUEST_POINTS_NEEDED))} Quest Points`,
        `I would have an advantage if I could fight ${red('Level 33 Knights')} and if I had a smithing level of ${red('26.')}`,
    );

export const BLACK_KNIGHTS_FORTRESS_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) => notStartedJournal(player.getQuestPoints()),
    [Stage.started]: journal(
        `${red('Sir Amik Varze')} asked me to investigate the ${red("Black Knights' Fortress")} which is located on ${red('Ice Mountain.')}`,
        `I need to disguise myself to gain entry to the ${red("Black Knights' Fortress.")}`,
    ),
    [Stage.heardPlan]: journal(investigated, `${eavesdropped} ${red('cabbage.')}`),
    [Stage.sabotaged]: journal(
        investigated,
        done(`${eavesdropped} cabbage.`),
        `Now that I have sabotaged the witch's potion, I can claim my ${red('reward')} from ${red('Sir Amik Varze')} in ${red('Falador Castle.')}`,
    ),
    complete: journal(
        investigated,
        done(`${eavesdropped} cabbage.`),
        done(`I found a cabbage, and used it to destroy the potion, then claimed my reward for a job well done.`),
        '',
        QUEST_COMPLETE,
        red('Reward:'),
        '3 Quest Points',
        '2500gp',
    ),
};
