import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { REMAINS, Stage, allAreMended } from './stages';

/**
 * Broken where Jagex broke it: screenshots of March 2013, the game of August 2007, have the pages before the quest, of the railings, of the base to
 * find, of the cannon to mend and of the notes (github.com/Indio3/quest-journals); later ones, to 2020, all the others, with the same words where
 * both have one.
 *
 * UNVERIFIED (CQ-122): the last page, which 2009scape alone has. A picture of it would settle it.
 */
const joined = done('I have spoken to Captain Lawgof, he recruited me into the\nBlack Guard and asked me to help the dwarves.');
const page = (...lines: string[]): string => journal(joined, '', ...lines);
const SPEAK_AGAIN = `I need to ${red('speak to Captain Lawgof')} again.`;
const mending = page(`Captain Lawgof has asked me to ${red('fix the multicannon.')}`);

export const CANNON_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: `I can start this quest by speaking to ${red('Lawgof the Dwarven\nCaptain of the Black Watch')} ,he is defending an area\n${red('North-west of the Fishing Guild')} against ${red('goblin')} attack.`,
    [Stage.fixesRailings]: (player: Player): string =>
        allAreMended(player)
            ? page(done('I have repaired all the broken railings,'), 'I should report back to Captain Lawgof.')
            : page(`My first task is to ${red('fix the broken railings')}\nin the dwarves defensive perimeter.`),
    [Stage.checksTower]: page(
        done('I have repaired all the broken railings,'),
        `Captain Lawgof has asked me to check up on his guards at\n${red('the watchtower')} to the South of his camp.`,
    ),
    [Stage.hasBeenUp]: (player: Player): string =>
        player.inventory.has(REMAINS)
            ? page(
                  done('I went to the watchtower where I found the remains of\nGilob.'),
                  `I should take them back to ${red('Captain Lawgof.')}`,
              )
            : page(
                  done('I have repaired all the broken railings,'),
                  `Captain Lawgof has asked me to check up on his guards at\n${red('the watchtower')} to the South of his camp.`,
              ),
    [Stage.seeksBase]: page(
        done('I gave the remains to Captain Lawgof.'),
        `He sent me to find the ${red('Goblin base,')} South-east of the\ncamp.`,
    ),
    [Stage.seeksLollk]: page(done("I found the Goblin's base."), `Next I need to find the ${red('Dwarf child, Lollk.')}`),
    [Stage.freedLollk]: page(done('I have rescued Lollk and sent him back to the Captain.'), SPEAK_AGAIN),
    [Stage.hasToolkit]: mending,
    [Stage.mendedCannon]: page(done("I've fixed the broken multicannon,"), SPEAK_AGAIN),
    [Stage.seeksNulodion]: page(
        `Captain Lawgof asked me to find ${red('Nulodion the Engineer,')} he\nneeds to know what ${red('ammunition the multicannon')} fires.`,
    ),
    [Stage.hasNotes]: page(done("I've spoken to Nulodion,\nHe gave me an ammo mould and notes,"), SPEAK_AGAIN),
    complete: page(
        done("I've helped the dwarves keep out the Goblins, and found\nthe remains of their friend."),
        done('I fixed the cannon and got a mould for Captain Lawgof.'),
        `I can now ${red('buy a multicannon')} from ${red('Nulodion')} as a reward.`,
        '',
        QUEST_COMPLETE,
    ),
};
