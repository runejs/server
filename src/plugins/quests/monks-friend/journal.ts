import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's drunkmonk_journal.rs2, which has it from pictures of Old School, lines and all.
 *
 * UNVERIFIED (CQ-115): every page: none of 2006 is known. A picture of each would settle it.
 */
const blanket = done("Brother Omad asked me to recover a child's blanket.\nI found the secret cave and gave back the blanket.");
const IN_THE_FOREST = 'I found Brother Cedric in the forest south of Ardougne.';
const helped = `${IN_THE_FOREST} I\nsobered him up and I helped him fix his cart.`;
const wantsWood = journal(blanket, '', done(`${IN_THE_FOREST} I\nsobered him up.`), `He needs some ${red('wood')} for his cart`);

export const MONKS_FRIEND_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Brother Omad')} in the\n${red('Monastery')} south of ${red('Ardougne')}`,
    ),
    [Stage.looksForBlanket]: journal(
        `${red('Brother Omad')} asked me to recover a ${red("child's blanket")}.`,
        `I need to find a ${red('secret cave')} that is hidden under a ${red('ring of')}\n${red('stones')} in the ${red('forest')} south of ${red('Ardougne')}`,
    ),
    [Stage.returnedBlanket]: blanket,
    [Stage.looksForCedric]: journal(
        blanket,
        '',
        `I agreed to find ${red('Brother Cedric')}. He is somewhere in the\n${red('forest')} south of ${red('Ardougne')}`,
    ),
    [Stage.findsWater]: journal(blanket, '', done(IN_THE_FOREST), `I need to take him a ${red('jug of water')}`),
    [Stage.gaveWater]: wantsWood,
    [Stage.findsWood]: wantsWood,
    [Stage.cartIsMended]: journal(
        blanket,
        '',
        done(helped),
        `${red('Brother Cedric')} said that I should tell ${red('Brother Omad')} that\nhe is on the way.`,
    ),
    complete: journal(
        blanket,
        '',
        done(helped),
        '',
        done('I had a party with the Monks. There were party balloons\nand we danced the night away!'),
        '',
        QUEST_COMPLETE,
    ),
};
