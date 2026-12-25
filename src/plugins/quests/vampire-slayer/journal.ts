import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { GARLIC, HAMMER, STAKE, Stage } from './stages';

/**
 * 2009scape's VampireSlayer journal, its "When i'm ready" mended, its breaks and empty lines those of a video of 24 June
 * 2008 (TsTiP9vEBl8: not started, started, told how to kill).
 */
const morgan = done(`I spoke to Morgan in Draynor Village. He told me that the\nlocals are being attacked by a terrifying Vampire!`);
const harlow = done(`I have spoken to Dr Harlow. He seemed terribly drunk, and\nhe kept asking me to buy him drinks.`);
const goToTheManor = `When I'm ready, I should go to ${red('Draynor Manor')}, north of\nDraynor to kill the ${red('Vampire')} that's living in the basement.`;
const askDrHarlow = `I should see what advice ${red('Dr Harlow')} can give me about killing\n${red('Vampires.')}`;

/** What the player has for the vampire besides the stake and what is still to be fetched, by Lost City 377's vampire_journal. */
const weapons = (hasGarlic: boolean, hasHammer: boolean): string[] => {
    const given = `Dr Harlow gave me a stake to finish off the Vampire when\nI'm fighting it`;
    const driven = `. I've got a hammer to drive the stake deep\ninto the Vampire's chest`;
    const noGarlic = [
        '',
        `Dr Harlow said I should get some ${red('garlic')} to weaken the\n${red('Vampire')}. He thought I might find some ${red('garlic')} somewhere\nin ${red("Morgan's")} house.`,
    ];
    if (hasGarlic) {
        return hasHammer
            ? [done(`${given}${driven}, and I have some garlic which\nshould weaken the Vampire.`)]
            : [
                  done(`${given}, and I have some garlic which should weaken\nthe Vampire.`),
                  '',
                  `I'll need a hammer to drive the stake deeply into the\n${red("Vampire's")} chest. I can get a hammer from any general\nstore.`,
              ];
    }
    return hasHammer
        ? [done(`${given}${driven}.`), ...noGarlic]
        : [
              done(`${given}.`),
              ...noGarlic,
              `I'll also need a ${red('hammer')} to drive the stake deeply into the\n${red("Vampire's")} chest. I can get a ${red('hammer')} from any general\nstore.`,
          ];
};

export const VAMPIRE_SLAYER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        // Names in red, the rest in the journal's blue: Lost City 377 and a 2007 guide's screenshot agree
        `I can start this quest by speaking to ${red('Morgan')} who is in\n${red('Draynor Village.')}`,
        '',
        `Requirements:`,
        `Must be able to kill a level 34 ${red('Vampire.')}`,
    ),
    [Stage.started]: journal(
        morgan,
        '',
        `I need to speak to ${red('Dr Harlow')} who can normally be found in\nthe ${red('Blue Moon Inn')} in ${red('Varrock.')}`,
    ),
    [Stage.spokenToHarlow]: journal(morgan, '', harlow, '', askDrHarlow, goToTheManor),
    [Stage.toldHowToKill]: ({ inventory }: Player) =>
        journal(
            morgan,
            '',
            harlow,
            '',
            ...(inventory.has(STAKE) ? weapons(inventory.has(GARLIC), inventory.has(HAMMER)) : [askDrHarlow]),
            goToTheManor,
        ),
    complete: journal(
        morgan,
        '',
        harlow,
        '',
        done(`I have killed the Vampire, Count Draynor. Draynor Village is\nnow safe!`),
        QUEST_COMPLETE,
    ),
};
