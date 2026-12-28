import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage, isDone, stageOf } from './stages';

/**
 * Lost City 377's elena_journal.rs2, put together from pictures of films. The last lines before the end are on one of 24 May 2008 (3rX3qTywbIQ)
 * word for word, and the page of who has not begun on one of 28 November 2009 (yXbnY7t9K1o).
 *
 * UNVERIFIED (CB-120): the rest, which are of films from 2013 on or RuneScape's of today, and how the lines break. A film of 2006 of each page
 * would settle it.
 */
const inTheGarden = (stage: number): string[] => {
    const lines = [done("I've spoken to Edmond, he's asked me to help find his\ndaughter Elena.")];
    if (stage === Stage.started) {
        return [
            ...lines,
            '',
            `I need to get some Dwellberries for ${red('Alrena')} so she can\nmake me a ${red('Gasmask')}\nI'm told I'll find some in ${red("McGrubor's wood")}`,
        ];
    }
    lines.push(
        '',
        done(
            "Alrena has given me a Gasmask to protect me from the\nplague while in West Ardougne.\nShe's making a spare which will be in the cupboard.",
        ),
    );
    if (stage === Stage.hasMask) {
        return [...lines, '', `I need to talk to ${red('Edmond')} about getting into ${red('West\nArdougne')}`];
    }
    lines.push('', done("I've spoken to Edmond about getting into West Ardougne."));
    if (stage < Stage.soilIsSoft) {
        return [...lines, '', `I need to use ${red('Water')} to soften the ground in Edmond's\ngarden before I can dig into it.`];
    }
    lines.push('', done("I've softened the ground in Edmond's garden enough to\ndig."));
    return stage === Stage.soilIsSoft
        ? [...lines, '', `Now I need to dig a tunnel into ${red('West Ardougne')}`]
        : [...lines, '', done("I've dug a tunnel into the sewers.")];
};

const inTheSewer = (stage: number): string[] => {
    if (stage === Stage.dugThrough) {
        return ['', `I need to find a way out of the sewers and into ${red('West\nArdougne')}`];
    }
    if (stage === Stage.tiedRope) {
        return ['', "I've tied a rope to the sewer grill but I need help to pull it\noff."];
    }
    return ['', done("I've managed to clear the way into West Ardougne.")];
};

const inTheCity = (stage: number): string[] => {
    if (stage === Stage.openedPipe) {
        return ['', `Edmond told me to look out for an old family friend\nnamed ${red('Jethick.')}`];
    }
    if (stage <= Stage.returnedBook) {
        return [
            '',
            `I've spoken to ${red('Jethick')}, he thinks ${red('Elena')} was staying with\nthe ${red('Rehnison Family')}, in a timber house to the north of the\ncity.`,
        ];
    }
    const lines = [
        '',
        done("I've spoken to Jethick, he thinks Elena was staying with\nthe Rehnison Family, in a timber house to the north of the\ncity."),
    ];
    if (stage === Stage.spokeToParents) {
        return [...lines, '', `The ${red("Rehnisons' daughter Milli")} may have seen ${red('Elena.')}`];
    }
    lines.push('', done("I've spoken to Milli about Elena, she says Elena was taken\ninto one of the Plague Houses."));
    if (stage === Stage.spokeToMilli) {
        return [...lines, '', `I need to get access to the ${red('Plague House.')}\n${red('Milli')} said it was to the south of the city.`];
    }
    if (stage <= Stage.spokeToClerk) {
        return [
            ...lines,
            '',
            `I need clearance from either the ${red('Head Mourner')} or ${red('Bravek')}\nto get into the ${red('Plague House')}`,
        ];
    }
    lines.push('', done('Bravek might give me clearance if I make his Hangover\nCure.'));
    if (stage === Stage.hasNote) {
        return [...lines, '', `I need to bring ${red('Bravek')} the ${red('Hangover Cure')} when I work it\nout.`];
    }
    lines.push('', done("I've given Bravek the Hangover Cure and he has given me\na warrant to enter the plague House."));
    if (stage === Stage.curedBravek) {
        return [...lines, '', `I need to get into the ${red('Plague House')} and find ${red('Elena')}.`];
    }
    lines.push('', done("I've freed Elena from the Plague House."));
    return stage === Stage.freedElena
        ? [...lines, '', `I should go and talk to ${red('Edmond')} again.`]
        : [
              ...lines,
              '',
              done("I've spoken to Edmond and he thanked me for rescuing his\ndaughter Elena. He's given me a spell to learn as a reward."),
              '',
              QUEST_COMPLETE,
          ];
};

const page = (player: Player): string => {
    const stage = stageOf(player);
    return journal(
        ...inTheGarden(stage),
        ...(stage >= Stage.dugThrough || isDone(player) ? inTheSewer(stage) : []),
        ...(stage >= Stage.openedPipe ? inTheCity(stage) : []),
    );
};

export const PLAGUE_CITY_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Edmond')} who is in ${red('East\nArdougne')}`,
        '',
        "There aren't any requirements for this Quest.",
    ),
    ...Object.fromEntries([...Array(Stage.freedElena).keys()].map(stage => stage + 1).map(stage => [stage, page])),
    complete: page,
};
