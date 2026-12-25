import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { type Colour, Stage, WANTED } from './stages';

/**
 * 2009scape's GoblinDiplomacy journal, with the breaks and the empty line of a video of 25 May 2007 (FVdWI8uTVH8, 0:15, at
 * the orange armour), and its first and last page as a film of the game of August 2007 has them (4AmdpaX2yb0, 0:07 and 2:36): an
 * empty line between all that is done, and what the goblins gave. Its "on the bring of civil war" is the OSRS "brink"; its brown page writes the
 * brown lines over the blue ones, which here follow them; and its "Maybe the generals…" line gets the full stop the
 * line before it lacks.
 */
const spoke = done(
    `I spoke to Generals Wartface and Bentnoze in the Goblin\nVillage and found that the goblins were on the brink of civil\nwar over the colour of their armour. I offered to help the\ngenerals by finding another colour that they both like.`,
);
const tried = (colour: Colour): string => done(`I brought the goblins some ${colour} goblin armour, but they\ndidn't like it.`);

const capitalised = (colour: Colour): string => colour[0].toUpperCase() + colour.slice(1);

/** What to do about the colour wanted at `stage`: show it if carried, else find some. */
const bring = (stage: number, player: Player): string => {
    const { colour, mail } = WANTED[stage];
    const armour = `${capitalised(colour)} Goblin Armour.`;
    return player.inventory.has(mail)
        ? `I have some ${red(armour)} I should show it to the\ngenerals.`
        : `I should bring the goblins some ${red(armour)}\nMaybe the generals will know where to get some.`;
};

export const GOBLIN_DIPLOMACY_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Generals Wartface\nand Bentnoze')} in the ${red('Goblin Village.')}`,
        `There are no requirements for this quest.`,
    ),
    [Stage.wantsOrange]: (player: Player) => journal(spoke, '', bring(Stage.wantsOrange, player)),
    [Stage.wantsBlue]: (player: Player) => journal(spoke, '', tried('orange'), '', bring(Stage.wantsBlue, player)),
    [Stage.wantsBrown]: (player: Player) => journal(spoke, '', tried('orange'), '', tried('blue'), '', bring(Stage.wantsBrown, player)),
    complete: journal(
        spoke,
        '',
        tried('orange'),
        '',
        tried('blue'),
        '',
        done(
            `Unfortunately the goblins were very stupid, and it turned\nout they liked the original colour the most. That's goblins\nfor you I guess.`,
        ),
        '',
        QUEST_COMPLETE,
        '',
        `The goblins gave me a gold bar and I also earned 200\nCrafting XP and 5 quest points!`,
    ),
};
