import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage, Trail, stageOf, stateOf } from './stages';

/**
 * Lost City 377's golem_journal.rs2, line for line.
 *
 * UNVERIFIED (CQ-103): all of it. Lost City took the pages from Old School of October 2025, and the one before the start from RuneScape 3;
 * no film or picture of 2006 or 2007 shows one. A picture would settle each.
 */
const spoken = done('I have spoken to the golem.');
const repaired = done('I have repaired the golem.');
const wantsThePortalOpened = done('The golem asked me to open the portal so it could defeat a\ndemon.');
const talkedToElissa = done('I talked to Elissa about the letter from the desert.');
const tookTheNotes = done("I took Varmen's notes from the Digsite Exam Centre.");
const retrieved = done('I have retrieved the missing statuette from the Varrock\nMuseum.');
const retrievedAndRepaired = done('I have retrieved the missing statuette from the Varrock\nMuseum and repaired the puzzle in the temple.');
const opened = done('I have opened the portal.');
const visited = done("I have visited the demon's lair and seen its skeleton.");
const told = done('I told the golem that the demon was dead, but it did not\nbelieve me!');

/** What the letter has led to, for as long as the statuette has not been heard of. */
const trail = (player: Player): string[] => {
    const state = stateOf(player);
    switch (state.trail) {
        case Trail.readLetter:
            return [`Maybe I should speak to ${red('Elissa')} at the ${red('Digsite')} about the letter I\nfound in Uzer.`];
        case Trail.askedElissa:
            return [
                talkedToElissa,
                `Elissa told me that ${red("Varmen's expedition notes")} are in the\nlibrary in the ${red('Exam Centre')}.`,
            ];
        case Trail.readNotes:
            return [
                talkedToElissa,
                tookTheNotes,
                ...(stageOf(player) === Stage.repaired
                    ? [`According to ${red("Varmen's notes")}, he removed the ${red('statuette')}\nduring his expedition.`]
                    : []),
            ];
        default:
            return [];
    }
};

const toOpenThePortal = (player: Player): string[] => {
    const { statuetteTaken, seenBelow } = stateOf(player);
    if (statuetteTaken) {
        return [];
    }
    return [
        seenBelow
            ? `To open the portal I will need to find a missing ${red('statuette')}.`
            : `I should go down the stairs in ${red('Uzer')} and work out how to open\nthe ${red('portal')}.`,
    ];
};

const asksForThePortal = `The ${red('golem')} asked me to open the ${red('portal')} so it can defeat a\n${red('demon')}.`;

const theStatuette = (player: Player): string[] => {
    const { statuetteTaken, seenBelow } = stateOf(player);
    if (statuetteTaken) {
        return [retrieved, `I should take the ${red('statuette')} to Uzer and put it back in the\ntemple.`];
    }
    return seenBelow ? [`To open the portal I will need the missing statuette which is in\nthe ${red('Varrock Museum')}.`] : [];
};

const throughTheDoor = [spoken, repaired, wantsThePortalOpened, talkedToElissa, tookTheNotes, retrievedAndRepaired, opened];

export const THE_GOLEM_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) =>
        journal(
            `I can start this quest by speaking to the golem who is in the\nruined city of ${red('Uzer')}, which is in the desert to the east of ${red('Shantay\nPass')}.`,
            ...trail(player),
        ),
    [Stage.started]: (player: Player) => journal(spoken, `The ${red('golem')} asked me to repair him.`, ...trail(player)),
    [Stage.repaired]: (player: Player) => journal(spoken, repaired, asksForThePortal, ...toOpenThePortal(player), ...trail(player)),
    [Stage.knowsOfStatuette]: (player: Player) =>
        journal(spoken, repaired, asksForThePortal, ...toOpenThePortal(player), talkedToElissa, tookTheNotes, ...theStatuette(player)),
    [Stage.statuetteInserted]: journal(
        spoken,
        repaired,
        asksForThePortal,
        talkedToElissa,
        tookTheNotes,
        retrievedAndRepaired,
        `I should turn the ${red('statuettes')} to the correct sequence to open\nthe ${red('portal')}.`,
    ),
    [Stage.doorOpen]: journal(...throughTheDoor, `I should find out what happened to the ${red('demon')}.`),
    [Stage.enteredPortal]: journal(...throughTheDoor, visited, `I should inform the ${red('golem')}\nthat the ${red('demon')} is dead.`),
    [Stage.toldGolem]: journal(
        ...throughTheDoor,
        visited,
        told,
        `I should find some way to convince the ${red('golem')} that its task is\ndone.`,
    ),
    complete: journal(
        spoken,
        repaired,
        wantsThePortalOpened,
        talkedToElissa,
        tookTheNotes,
        retrievedAndRepaired,
        opened,
        visited,
        told,
        done('I reprogrammed the golem so that it knows its task is\ncomplete.'),
        QUEST_COMPLETE,
    ),
};
