import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Svidi, who walks in circles in the wood east of Rellekka, to somebody who has not begun Mountain Daughter: OSRS's Transcript:Svidi.
 *
 * UNVERIFIED (MF-188): that the words are of 2006 (both games have them, so of August 2007 or before), and the faces. A film of 2006 of Svidi would settle
 * them.
 */
export default {
    pluginId: 'rs:before_mountain_daughter',
    hooks: [
        plainTalk('rs:svidi', [
            player => [Mood.quiz, `Hello. Where are you going?`],
            npc => [Mood.angry, `None of your business! Leave me alone!`],
            player => [Mood.neutral, `It just seemed as if you were walking in circles.`],
            npc => [Mood.angry, `No I'm not! Now leave me alone!`],
            player => [Mood.neutral, `Okay, okay.`],
        ]),
    ],
} satisfies ContentPlugin;
