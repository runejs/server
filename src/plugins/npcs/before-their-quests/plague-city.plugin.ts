import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * Plague City's people, to somebody who has not begun it: Lost City 377's scripts of quest_elena, which OSRS's transcripts match.
 * Bravek and the other Rehnisons are not here: 377 has no word of theirs before the quest, and their doors are shut.
 */
export default {
    pluginId: 'rs:before_plague_city',
    hooks: [
        tells('rs:billy_rehnison', `Billy isn't interested in talking.`),
        plainTalk('rs:jethick', [npc => [Mood.neutral, `Hello, I don't recognise you. We don't get many newcomers around here.`]]),
        plainTalk('rs:alrena', [
            player => [Mood.neutral, `Hello Madam.`],
            npc => [Mood.neutral, `Oh, hello there.`],
            player => [Mood.quiz, `Are you ok?`],
            npc => [Mood.sad, `Not too bad... I've just got some troubles on my mind...`],
        ]),
    ],
} satisfies ContentPlugin;
