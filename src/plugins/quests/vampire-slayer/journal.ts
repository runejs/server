import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/** 2009scape's VampireSlayer journal, its "When i'm ready" mended. */
const morgan = done(`I spoke to Morgan in Draynor Village. He told me that the locals are being attacked by a terrifying Vampire!`);
const harlow = done(`I have spoken to Dr Harlow. He seemed terribly drunk, and he kept asking me to buy him drinks.`);
const goToTheManor = `When I'm ready, I should go to ${red('Draynor Manor')}, north of Draynor to kill the ${red('Vampire')} that's living in the basement.`;

export const VAMPIRE_SLAYER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        // Names in red, the rest in the journal's blue: Lost City 377 and a 2007 guide's screenshot agree
        `I can start this quest by speaking to ${red('Morgan')} who is in ${red('Draynor Village.')}`,
        `Requirements:`,
        `Must be able to kill a level 34 ${red('Vampire.')}`,
    ),
    [Stage.started]: journal(
        morgan,
        `I need to speak to ${red('Dr Harlow')} who can normally be found in the ${red('Blue Moon Inn')} in ${red('Varrock.')}`,
    ),
    [Stage.spokenToHarlow]: journal(
        morgan,
        harlow,
        `I should see what advice ${red('Dr Harlow')} can give me about killing ${red('Vampires.')}`,
        goToTheManor,
    ),
    [Stage.toldHowToKill]: journal(
        morgan,
        harlow,
        done(
            `Dr Harlow gave me a stake to finish off the Vampire when I'm fighting it. I've got a hammer to drive the stake deep into the Vampire's chest, and I have some garlic which should weaken the Vampire.`,
        ),
        goToTheManor,
    ),
    complete: journal(morgan, harlow, done(`I have killed the Vampire, Count Draynor. Draynor Village is now safe!`), QUEST_COMPLETE),
};
