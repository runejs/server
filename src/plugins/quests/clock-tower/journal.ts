import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { COGS, type Cog, Stage, stateOf } from './stages';

/**
 * Lost City 377's cog_journal.rs2, line by line.
 *
 * UNVERIFIED (MF-193): every page: none of 2006 is known. "Ardougne" in the second and later ones is 2009scape's, where Lost City has "Argougne". A
 * picture of each would settle it.
 */
const agreed = done('I spoke to Brother Kojo at the Clock Tower South of\nArdougne and agreed to help him repair the clock.');
const allPlaced = done('I have placed all four cogs successfully on the spindles.');

const NAMES: Record<Cog, string> = { blue: 'Blue Cog', black: 'Black Cog', white: 'White Cog', red: 'Red Cog' };
const lineOf = (cog: Cog, isPlaced: boolean): string =>
    isPlaced
        ? done(`I have successfully placed the ${NAMES[cog]} on its spindle`)
        : `I haven't placed the ${red(NAMES[cog])} on its ${red('spindle')} yet`;

const looksForCogs = (player: Player): string => {
    const { placed } = stateOf(player);
    return journal(
        agreed,
        'To repair the clock I need to find the four coloured cogs\nand place them on the four correctly coloured spindles.',
        ...COGS.map(cog => lineOf(cog, placed.includes(cog))),
    );
};

export const CLOCK_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by talking to ${red('Brother Kojo')} at the\n${red('Clock Tower')} which is located ${red('South')} of ${red('Ardougne')}`,
    ),
    [Stage.looksForCogs]: looksForCogs,
    [Stage.placedOne]: looksForCogs,
    [Stage.placedTwo]: looksForCogs,
    [Stage.placedThree]: looksForCogs,
    [Stage.placedAll]: journal(agreed, allPlaced, `I should speak to ${red('Brother Kojo')} and claim my ${red('reward')}`),
    complete: journal(agreed, allPlaced, done('Brother Kojo was grateful for all my help and rewarded me.'), '', QUEST_COMPLETE),
};
