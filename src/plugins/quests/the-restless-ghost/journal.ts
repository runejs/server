import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/** 2009scape's RestlessGhost journal, its wording kept ("He gave", "took it anyways"). */
const asked = done(`Father Aereck asked me to help him deal with the Ghost in the graveyard next to the church.`);
const amulet = done(`I found Father Urhney in the swamp south of Lumbridge. He gave me an Amulet of Ghostspeak to talk to the ghost.`);
const story = done(`I spoke to the Ghost and he told me he could not rest in peace because an evil wizard had stolen his skull.`);
const skull = done(`I found the Ghost's Skull in the basement of the Wizards' Tower. It was guarded by a skeleton, but I took it anyways.`);

export const RESTLESS_GHOST_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Father Aereck')} in the ${red('church')} next to ${red('Lumbridge Castle.')}`,
        `I must be unafraid of a ${red('Level 13 Skeleton')}`,
    ),
    [Stage.started]: journal(
        asked,
        `I should find ${red('Father Urhney')} who is an expert on ${red('ghosts.')} He lives in a ${red('shack')} in ${red('Lumbridge Swamp.')}`,
    ),
    [Stage.spokenUrhney]: journal(
        asked,
        done(`I should find Father Urhney who is an expert on ghosts. He lives in a shack in Lumbridge Swamp.`),
        `I should talk to the ${red('Ghost')} to find out why it is haunting the ${red('graveyard crypt')}`,
    ),
    [Stage.spokenGhost]: journal(
        asked,
        amulet,
        story,
        `I should go and search the ${red("Wizard's Tower South West of Lumbridge")} for the ${red("Ghost's Skull.")}`,
    ),
    [Stage.obtainedSkull]: journal(
        asked,
        amulet,
        story,
        skull,
        `I should take the ${red('Skull')} back to the ${red('Ghost')} so it can rest.`,
    ),
    complete: journal(
        asked,
        amulet,
        story,
        skull,
        done(`I placed the Skull in the Ghost's coffin, and allowed it to rest in peace once more, with gratitude for my help.`),
        QUEST_COMPLETE,
    ),
};
