import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Unferth of Burthorpe, to somebody he will not trouble with A Tail of Two Cats, which is how it is for everybody as yet: OSRS's Transcript:A Tail of Two Cats.
 *
 * UNVERIFIED (MF-191): that the words are of 2006, and the faces. A film of 2006 of him would settle them.
 */
export default {
    pluginId: 'rs:before_a_tail_of_two_cats',
    hooks: [
        plainTalk('rs:unferth', [
            npc => [Mood.sad, `Hello.`],
            player => [Mood.quiz, `What's wrong?`],
            npc => [Mood.sad, `It's fine. Nothing for you to worry about.`],
        ]),
    ],
} satisfies ContentPlugin;
