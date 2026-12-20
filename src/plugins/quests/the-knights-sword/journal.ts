import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { BLURITE_SWORD, PORTRAIT, Stage } from './stages';

/**
 * 2009scape's TheKnightsSword journal on 2004scape's stages: its 10 to 60 are 2004scape's 1 to 6, its 100 the
 * completion. Its completed journal leaves out the first paragraphs, as 2009scape has it.
 */

const promised = done(`I told the Squire I would help him to replace the sword he has lost. It could only be made by an Imcando Dwarf.`);
const foundThurgo = done(
    `I found an Imcando Dwarf named Thurgo thanks to information provided by Reldo. He wasn't very talkative until I gave him a Redberry pie, which he gobbled up.`,
);
const tookPortrait = done(`Thurgo needed a picture of the sword before he could start work on a replacement. I took him a portrait of it.`);

/** The portrait's stage, by whether the player holds it. */
export const portraitJournal = (holdsPortrait: boolean): string =>
    journal(
        promised,
        foundThurgo,
        done(`Thurgo needed a picture of the sword to replace.`),
        holdsPortrait
            ? `I now have a picture of the ${red("Knight's Sword")} - I should take it to ${red('Thurgo')} so that he can duplicate it.`
            : `The Squire told me about a ${red('portrait')} which has a ${red('picture of the sword')} in ${red("Sir Vyvin's room")}`,
    );

/** The blurite stage, by whether Thurgo has made the sword (carried, worn or banked). */
export const materialsJournal = (swordMade: boolean): string =>
    journal(
        promised,
        foundThurgo,
        tookPortrait,
        ...(swordMade
            ? [
                  done(`Thurgo has now smithed me a replica of Sir Vyvin's sword.`),
                  `I should return it to the ${red('Squire')} for my ${red('reward')}`,
              ]
            : [
                  `According to ${red('Thurgo')} to make a ${red('replica sword')} he will need ${red('two Iron Bars')} and some ${red('Blurite Ore. Blurite Ore')} can only be found ${red("deep in the caves below Thurgo's house")}`,
              ]),
    );

const swordMade = (player: Player): boolean =>
    player.inventory.has(BLURITE_SWORD) || player.isItemEquipped(BLURITE_SWORD) || player.bank.has(BLURITE_SWORD);

export const THE_KNIGHTS_SWORD_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to the ${red('Squire')} in the courtyard of the ${red("White Knights' Castle")} in ${red('southern Falador')}`,
        `To complete this quest I need:`,
        red('Level 10 Mining'),
        `and to be unafraid of ${red('Level 57 Ice Warriors.')}`,
    ),
    [Stage.started]: journal(
        promised,
        `The Squire suggests I speak to ${red('Reldo')} in the ${red('Varrock Palace Library')} for information about the ${red('Imcando Dwarves')}`,
    ),
    [Stage.spokenReldo]: journal(
        promised,
        `Reldo couldn't give me much information about the ${red('Imcando')} except a few live on the ${red('southern peninsula of Asgarnia,')} they dislike strangers, and LOVE ${red('redberry pies.')}`,
    ),
    [Stage.givenPie]: journal(promised, foundThurgo, `He will help me now I have gained his trust through ${red('pie')}`),
    [Stage.spokenThurgo]: journal(
        promised,
        foundThurgo,
        `${red('Thurgo')} needs a ${red('picture of the sword')} before he can help.`,
        `I should probably ask the ${red('Squire')} about obtaining one`,
    ),
    [Stage.lookingPortrait]: (player: Player) => portraitJournal(player.inventory.has(PORTRAIT)),
    [Stage.lookingBlurite]: (player: Player) => materialsJournal(swordMade(player)),
    complete: journal(
        tookPortrait,
        done(
            `After bringing Thurgo two iron bars and some blurite ore he made me a fine replica of Sir Vyvin's Sword, which I returned to the Squire for a reward.`,
        ),
        QUEST_COMPLETE,
    ),
};
