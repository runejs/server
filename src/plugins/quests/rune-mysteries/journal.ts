import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * 2009scape's RuneMysteries journal. Its highlighted names were lost in the transcription (double spaces mark them);
 * they are put back in red. "They They discovered" there is a transcription slip and reads "They discovered".
 */
const talisman = [
    done(
        `I spoke to Duke Horacio and he showed me a strange talisman that had been found by one of his subjects. I agreed to take it to the Wizards' Tower, South West of Lumbridge for further examination by the wizards.`,
    ),
];
const helping = [
    ...talisman,
    done(`I gave the Talisman to the Head of the Tower and agreed to help him with his research into rune stones.`),
];
const delivered = [...helping, done(`I took the research package to Varrock and delivered it.`)];
const notes = [
    ...delivered,
    done(`Aubury was interested in the research package and gave me his own research notes to deliver to Sedridor.`),
];

export const RUNE_MYSTERIES_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Duke Horacio')} of ${red('Lumbridge')}, upstairs in ${red('Lumbridge Castle')}.`,
    ),
    [Stage.started]: journal(...talisman, `I need to find the ${red('Head Wizard')} and give him the ${red('Talisman')}`),
    [Stage.givenTalisman]: journal(
        ...talisman,
        done(`I gave the Talisman to the Wizard but I didn't want to help him in his research right now.`),
        `I should talk to ${red('Sedridor')} again to continue this quest.`,
    ),
    [Stage.receivedPackage]: journal(...helping, `I should take this ${red('Research Package')} to ${red('Aubury')} in ${red('Varrock')}`),
    [Stage.givenPackage]: journal(
        ...delivered,
        `I should speak to ${red('Aubury')} again when he has finished examining the ${red('research package')} I have delivered to him.`,
    ),
    [Stage.receivedNotes]: journal(...notes, `I should take the ${red('notes')} to ${red('Sedridor')} and see what he says`),
    complete: journal(
        ...notes,
        done(
            `I brought Sedridor the research notes that Aubury had compiled so that he could compare their research. They discovered that it was now possible to create new rune stones, a skill that had been thought lost forever.`,
        ),
        done(`In return for all of my help they taught me how to do this, and will teleport me to mine blank runes anytime.`),
        QUEST_COMPLETE,
    ),
};
