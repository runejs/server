import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Cyreg Paddlehorn by his boats in Mort Myre, to somebody who has not begun In Search of the Myreque: OSRS's Transcript:Cyreg Paddlehorn. Of Curpile Fyod it has
 * nothing before the quest.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the face. A film of 2006 of Cyreg would settle them.
 */
export default {
    pluginId: 'rs:before_in_search_of_the_myreque',
    hooks: [
        plainTalk('rs:cyreg_paddlehorn', [
            npc => [
                Mood.neutral,
                `Hello there friend. I'm afraid all boat rides are out of service due to the high ghast activity in Mort Myre.`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
