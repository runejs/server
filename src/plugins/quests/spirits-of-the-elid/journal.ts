import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { STATUETTE, Stage, carries } from './stages';

/**
 * What is done stands struck through in RuneScape's words: its wiki has the finished page, a line for each deed
 * (Transcript:Spirits of the Elid/Journal), "Eldinis" and "waterchannels" with it. Ghaslor and Jareesh are spelled as in the recorded talk, where
 * the page has "Ghastor" and "Jaressh", and it is "The spirits" for "This spirits".
 *
 * UNVERIFIED (SE-H): that they were so in 2006, and all that is still to be done at each stage, which is ours: that page itself says it lacks it.
 * A picture of a page would settle it.
 */
const heardOfTheCurse = journal(
    done('I spoke to Awusah the mayor of Nardah.'),
    done("Awusah asked me to look around Nardah for clues as to why the town's water source had dried up."),
);
const hasTheBallad = done('Ghaslor the village elder gave me an item called the Ballad of Jareesh that seems to contain lots of clues.');
const knowsOfTheCave = done('I worked out that I needed to enter a cave at the source of the river Elid.');
const throughTheRobedDoor = done(
    'I used an ancestral key and wore some robes of Eldinis that I had found in the shrine in Nardah to get through some double doors in the cave.',
);
const reachedTheSpirits = done(
    'I killed 3 golems and unblocked three waterchannels in various ways. This allowed me to get through another pair of double doors.',
);
const learnedWhy = journal(
    done('I have spoken to the Spirits of the Elid.'),
    done(
        'The spirits told me the townspeople of Nardah threw away a statue of Elidinis. As a result they were cursed to have no water. As long as they did not have the statue the curse will stand.',
    ),
);
const learnedWhere = done('I spoke to Awusah again. He told me the statuette was thrown down a crevice to the west of Nardah.');
const metTheGenie = done(
    'I met a genie down the crevice. He told me that he had the statuette which he would give it to me exchange for the sole of Awusah!',
);
const dealt = done(
    "I have cut the soles from Awusah's shoes. Fortunately the genie wanted Awusah's soles and not Awusah's soul. We have completed the trade.",
);

const seeksTheSpirits = `I should find the ${red('spirits')} at the source of the ${red('river Elid')}.`;

const uptoBallad = [heardOfTheCurse, hasTheBallad];
const uptoLake = [...uptoBallad, knowsOfTheCave, throughTheRobedDoor, reachedTheSpirits];
const uptoTrade = [...uptoLake, learnedWhy, learnedWhere, metTheGenie, dealt];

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
    [Stage.hasBallad]: journal(...uptoBallad, seeksTheSpirits),
    [Stage.inTheCaves]: journal(...uptoBallad, knowsOfTheCave, seeksTheSpirits),
    [Stage.robedDoorOpen]: journal(...uptoBallad, knowsOfTheCave, throughTheRobedDoor, seeksTheSpirits),
    [Stage.atTheLake]: journal(...uptoLake, `I should speak to the ${red('spirits')}.`),
    [Stage.heardTheSpirits]: journal(...uptoLake, learnedWhy, `I should tell ${red('Awusah')} what they said.`),
    [Stage.knowsOfTheCrevice]: journal(...uptoLake, learnedWhy, learnedWhere, `I should look for it in the ${red('crevice')}.`),
    [Stage.dealt]: journal(
        ...uptoLake,
        learnedWhy,
        learnedWhere,
        metTheGenie,
        `I should bring the ${red('genie')} the ${red('sole')} of the mayor of Nardah.`,
    ),
    [Stage.hasStatuette]: (player: Player) =>
        journal(
            ...uptoTrade,
            carries(player, STATUETTE)
                ? `I should put the ${red('statuette')} back in the ${red('shrine')} in Nardah.`
                : `I have lost the ${red('statuette')}. Perhaps the ${red('genie')} has it again.`,
        ),
    complete: journal(
        ...uptoTrade,
        done('I have returned the statuette to the shrine of Elidinis. The curse is lifted and the town has its water supply back.'),
        '',
        QUEST_COMPLETE,
    ),
};
