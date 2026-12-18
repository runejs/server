import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';

/** 2009scape's DoricsQuest journal. */
export const DORICS_QUEST_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Doric')} who is ${red('North of Falador')}.`,
        `There aren't any requirements but ${red('Level 15 Mining')} will help.`,
    ),
    10: journal(
        done(`I have spoken to Doric. He agreed to let me use his anvils if I bring him some materials.`),
        `I need to collect the following materials and bring them all to ${red('Doric')}:`,
        red('6 Clay.'),
        red('4 Copper Ore.'),
        red('2 Iron Ore.'),
    ),
    complete: journal(
        done(`I have spoken to Doric.`),
        done(`I have collected some Clay, Copper Ore, and Iron Ore.`),
        done(`Doric rewarded me for all my hard work.`),
        done(`I can now use Doric's Anvils whenever I want.`),
        QUEST_COMPLETE,
    ),
};
