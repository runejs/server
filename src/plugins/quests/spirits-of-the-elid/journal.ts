import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { STATUETTE, Stage, carries } from './stages';

/**
 * UNVERIFIED (SE-H): all of it. Nobody has the journal of this quest at any stage, in either wiki, on film or recorded, so these are our own plain words for what the
 * quest itself says. A picture of a page would settle it.
 */
const heardOfTheCurse = done('Awusah, the mayor of Nardah, told me that his town is cursed:\nits fountain has dried up.');
const hasTheBallad = done('Ghaslor gave me the ballad of Jareesh, who went to look for the\nspirits of the river Elid.');
const reachedTheSpirits = done('I found the spirits at the source of the river.');
const learnedWhy = done('They cursed Nardah because its people threw away their\nstatuette of Elidinis.');
const learnedWhere = done('The mayor told me that it was thrown into a crevice west of\nthe town.');
const dealt = done('The genie down there wanted the sole of the mayor for it.');

const seeksTheSpirits = `I should find the ${red('spirits')} at the source of the ${red('river Elid')}.`;

export const SPIRITS_OF_THE_ELID_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Awusah the mayor')} in\n${red('Nardah')}, south east of ${red('Pollnivneach')}.`,
        `Level 33 ${red('Magic')}`,
        `Level 37 ${red('Ranged')}`,
        `Level 37 ${red('Mining')}`,
        `Level 37 ${red('Thieving')}`,
        `I must be able to defeat three ${red('level 75 monsters')}.`,
    ),
    [Stage.started]: journal(heardOfTheCurse, `I should ask the people of ${red('Nardah')} what they know of it.`),
    [Stage.hasBallad]: journal(heardOfTheCurse, hasTheBallad, seeksTheSpirits),
    [Stage.inTheCaves]: journal(heardOfTheCurse, hasTheBallad, seeksTheSpirits),
    [Stage.robedDoorOpen]: journal(heardOfTheCurse, hasTheBallad, seeksTheSpirits),
    [Stage.atTheLake]: journal(heardOfTheCurse, hasTheBallad, reachedTheSpirits, `I should speak to the ${red('spirits')}.`),
    [Stage.heardTheSpirits]: journal(
        heardOfTheCurse,
        hasTheBallad,
        reachedTheSpirits,
        learnedWhy,
        `I should tell ${red('Awusah')} what they said.`,
    ),
    [Stage.knowsOfTheCrevice]: journal(
        heardOfTheCurse,
        hasTheBallad,
        reachedTheSpirits,
        learnedWhy,
        learnedWhere,
        `I should look for it in the ${red('crevice')}.`,
    ),
    [Stage.dealt]: journal(
        heardOfTheCurse,
        hasTheBallad,
        reachedTheSpirits,
        learnedWhy,
        learnedWhere,
        `The ${red('genie')} down there will give it to me for the ${red('sole')} of the\nmayor of Nardah.`,
    ),
    [Stage.hasStatuette]: (player: Player) =>
        journal(
            heardOfTheCurse,
            hasTheBallad,
            reachedTheSpirits,
            learnedWhy,
            learnedWhere,
            dealt,
            carries(player, STATUETTE)
                ? `I should put the ${red('statuette')} back in the ${red('shrine')} in Nardah.`
                : `I have lost the ${red('statuette')}. Perhaps the ${red('genie')} has it again.`,
        ),
    complete: journal(
        heardOfTheCurse,
        hasTheBallad,
        reachedTheSpirits,
        learnedWhy,
        learnedWhere,
        dealt,
        done('I put the statuette back in its place, and the curse was lifted.'),
        '',
        QUEST_COMPLETE,
    ),
};
