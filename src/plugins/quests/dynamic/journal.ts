import type { DynamicQuestState } from './state';
import type { DynamicQuest } from './store';

const struck = (text: string): string => `<str><col=000000>${text}</col></str>`;
const current = (text: string): string => `<col=000080>${text}</col>`;

/**
 * A dynamic quest's journal, in the game's style: what the player has done struck through in black, then the
 * current act's summary in blue. The sentences come from the beats the player has played, so two players who took
 * different branches read different journals.
 */
export const renderJournal = (quest: DynamicQuest, state: DynamicQuestState): string => {
    const saga = quest.saga;
    if (state.act === 0 && !state.ending) {
        return current(saga.journal.notStarted);
    }

    const done = state.journal
        .map(beatId => quest.beat(beatId)?.journal)
        .filter((sentence): sentence is string => !!sentence)
        .map(struck);

    if (state.ending) {
        const ending = saga.endings.find(candidate => candidate.id === state.ending);
        return [...done, ...(ending ? [struck(ending.journal)] : []), '', '<col=ff0000>QUEST COMPLETE!</col>'].join('\n');
    }

    const act = saga.acts.find(candidate => candidate.n === state.act);
    return [...done, ...(act ? [current(act.journal)] : [])].join('\n');
};
