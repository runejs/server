import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's ball_journal.rs2, which has the second page off a film, and the rest from RuneScape 3 and Old School; and the witch to be
 * avoided, whom its author left out as "too hand-holding" and both games have (Transcript:Witch's House/Journal): in Old School's words here,
 * RuneScape has "as I make my way to the shed, where the boy's ball is".
 *
 * UNVERIFIED (CQ-114): every page but the second, for 2006: what both games have was in the game of August 2007. A picture of each would settle it.
 */
const agreed = done('A small boy has kicked his ball over the fence into the\nnearby garden, and I have agreed to retrieve it for him.');
const intoTheGarden = journal(
    agreed,
    done('I have found a magnet in a cupboard in the basement.'),
    `I have worked out how to unlock the back door to the ${red('garden')}`,
    `I should avoid the ${red('witch')} to reach the shed with the ${red('ball')}.`,
);

export const BALL_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to the ${red('little boy')} standing by the long garden just ${red('north of taverley')}`,
        `I must be able to defeat a ${red('level 53 enemy')}`,
    ),
    [Stage.started]: journal(agreed, `I should find a way into the ${red('garden')} where the ${red('ball')} is`),
    [Stage.foundMagnet]: journal(agreed, `I have found a ${red('magnet')} in a cupboard in the basement`),
    [Stage.unlockedBackDoor]: intoTheGarden,
    [Stage.readDiary]: intoTheGarden,
    [Stage.beatExperiment]: journal(agreed, `Now the ${red('shapeshifter')} is dead I should return the boy's ${red('ball')}`),
    complete: journal(
        agreed,
        done(
            "After puzzling through the strangely elaborate security\nsystem, and defeating a very strange monster, I returned\nthe child's ball to him, and he thanked me for my help.",
        ),
        '',
        QUEST_COMPLETE,
    ),
};
