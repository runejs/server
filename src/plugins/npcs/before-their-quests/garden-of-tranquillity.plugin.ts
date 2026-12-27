import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Bernald of Burthorpe and his vines, to somebody who has not begun Garden of Tranquillity: OSRS's Transcript:Bernald. Queen Ellamaria's first talk is the
 * quest's own.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the faces. A film of 2006 of Bernald would settle them.
 */
export default {
    pluginId: 'rs:before_garden_of_tranquillity',
    hooks: [
        plainTalk('rs:bernald', [
            npc => [Mood.quiz, `Do you know anything about grapevine diseases?`],
            player => [Mood.neutral, `No, I'm afraid I don't.`],
            npc => [Mood.sad, `Oh that's a shame. I hope I find someone soon, otherwise I could lose all this year's crops.`],
        ]),
    ],
} satisfies ContentPlugin;
