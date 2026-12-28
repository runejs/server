import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Poison, Stage, hasFoundThread, hasMatchedPrints, owns, poisonOf } from './case';
import { DAGGER, PUNGENT_POT } from './evidence';

/**
 * Lost City 377's murder_journal.rs2, which has its pages from a film and three pictures, none of them here.
 *
 * UNVERIFIED (MT-89): their day. And the page of indisputable evidence: Lost City shows it for the poison alone, which the guard then will not have; ours waits
 * for all three.
 */
const murdered = done(
    'Lord Sinclair, a prominent nobleman, had been horribly\nmurdered at his mansion. The guards had been sent to\ninvestigate his murder, but have been completely stuck.',
);
const solved =
    'One of the guards asked me for my help in solving the\nmurder. After careful examination of the crime scene and\ninterrogating all suspects, I worked out who was guilty.';

const hasAllProof = (player: Player): boolean =>
    hasFoundThread(player) && hasMatchedPrints(player) && poisonOf(player) === Poison.disproved;

const underWay = (player: Player): string =>
    hasAllProof(player)
        ? journal(
              murdered,
              done(solved),
              `I have ${red('indisputable evidence')} of who the murderer must be.\nI should take it to one of the ${red('Guards')} immediately.`,
          )
        : journal(
              murdered,
              `One of the ${red('guards')} has asked me for my help in solving the\nmurder. I should ${red('examine the crime scene')} very closely for\nevidence, and ${red('investigate everybody')} in the area carefully`,
              '',
              hasFoundThread(player) ? `I have found some ${red('coloured thread')}. It might be useful.` : '',
              owns(player, DAGGER) ? `I have taken the ${red('murder weapon')}. I think it might help me.` : '',
              owns(player, PUNGENT_POT) ? `I have a ${red('strange smelling pot')}. It seems like a clue.` : '',
          );

export const MURDER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to one of the ${red('Guards')} at\nthe ${red('Sinclair Mansion')}, North of the ${red(`Seer's Village`)}`,
    ),
    [Stage.started]: underWay,
    complete: journal(
        murdered,
        done(
            `${solved} I\ntook the evidence I had collected to the Guards and\nexplained how it could identify the killer. Impressed with\nmy deductions, the killer was arrested and I was given a\nfair reward for my help in solving the crime.`,
        ),
        '',
        QUEST_COMPLETE,
    ),
};
