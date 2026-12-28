import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's druid_journal.rs2, whose words are those of the films that open it: with the meats to fetch and complete in the
 * game of August 2007 (uWhSsATZubQ, 2:18 and 12:38), with the reward to claim on 15 October 2007 (4o0_I0tTeRQ, 2:22).
 */
// The pages before the quest and on the way to Sanfew are on no film, but their texts are in the two later games' journals, so of August 2007 at the latest.

const toldKaqemeex = done(`I told Kaqemeex I would help them prepare their ceremony.`);
const gaveMeats = done(`The ceremony required various meats being placed in the Cauldron of Thunder. I did this and gave them to Sanfew.`);

export const DRUIDIC_RITUAL_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Kaqemeex')} who is at the ${red('Druids Circle')} just ${red('North')} of ${red('Taverley')}`,
    ),
    [Stage.started]: journal(toldKaqemeex, `I should speak to ${red('Sanfew')} in the village to the ${red('South')}`),
    [Stage.spokenToSanfew]: journal(
        toldKaqemeex,
        '',
        `${red('Sanfew')} told me for the ritual they would need me to place ${red('raw bear meat')}, ${red('raw chicken')}, ${red('raw rat meat')} and ${red('raw beef')} in\nthe ${red('Cauldron of Thunder')} in the ${red('dungeon South')} of ${red('Taverley')}`,
    ),
    [Stage.givenIngredients]: journal(toldKaqemeex, gaveMeats, `I should speak to ${red('Kaqemeex')} again and claim my ${red('reward')}.`),
    complete: journal(toldKaqemeex, gaveMeats, done(`Kaqemeex then taught me the basics of the skill Herblore.`), '', QUEST_COMPLETE),
};
