import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * 2009scape's RuneMysteries journal, corrected line for line by videos of 2008: U3O_aHm3TxU and 12JjImJ3xXc (27 January:
 * not started, started, the package delivered), 2IxO2rJnRbQ (29 November: the package, the notes) and ahukI7Thtlo (6 June). Its highlighted names were lost in the transcription (double spaces mark them);
 * they are put back in red. "They They discovered" there is a transcription slip and reads "They discovered".
 */
const talisman = [
    done(
        `I spoke to Duke Horacio and he showed me a strange\ntalisman that had been found by one of his subjects.\nI agreed to take it to the Wizards' Tower, South West of\nLumbridge for further examination by the wizards.`,
    ),
];
const helping = [
    ...talisman,
    done(`I gave the Talisman to the Head Wizard of the Tower and\nagreed to help him with his research into rune stones.`),
];
const delivered = [...helping, done(`I took the research package to Varrock and delivered it.`)];
const notes = [
    ...delivered,
    done(`Aubury was interested in the research package and gave\nme his own research notes to deliver to Sedridor.`),
];

export const RUNE_MYSTERIES_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Duke Horacio of\nLumbridge')}, upstairs in ${red('Lumbridge Castle')}`,
    ),
    [Stage.started]: journal(...talisman, `I need to find the ${red('Head Wizard')} and give him the ${red('Talisman')}`),
    [Stage.givenTalisman]: journal(
        ...talisman,
        done(`I gave the Talisman to the Wizard but I didn't want to help\nhim in his research right now.`),
        `I should talk to ${red('Sedridor')} again to continue this quest.`,
    ),
    [Stage.receivedPackage]: journal(...helping, `I should take this ${red('Research Package')} to ${red('Aubury')} in ${red('Varrock')}`),
    [Stage.givenPackage]: journal(
        ...delivered,
        `I should speak to ${red('Aubury')} again when he has finished\nexamining the ${red('research package')} I have delivered him.`,
    ),
    [Stage.receivedNotes]: journal(...notes, `I should take the ${red('notes')} to ${red('Sedridor')} and see what he says`),
    complete: journal(
        ...notes,
        done(
            `I brought Sedridor the research notes that Aubury had\ncompiled so that he could compare their research. They\ndiscovered that it was now possible to create new rune\nstones, a skill that had been thought lost forever.`,
        ),
        done(`In return for all of my help they taught me how to do this,\nand will teleport me to mine blank runes anytime.`),
        QUEST_COMPLETE,
    ),
};
