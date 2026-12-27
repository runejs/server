import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Sir Tiffy Cashien in Falador's park, to somebody who has not begun Recruitment Drive: OSRS's Transcript:Sir Tiffy Cashien.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the faces. A film of 2006 of him talked to by somebody new would settle them.
 */
export default {
    pluginId: 'rs:before_recruitment_drive',
    hooks: [
        plainTalk('rs:sir_tiffy_cashien', ({ appearance }) => [
            player => [Mood.happy, `Hello.`],
            npc => [Mood.happy, `What ho, ${appearance.gender === 1 ? 'milady' : 'sir'}. Spiffing day for a walk in the park, what?`],
            player => [Mood.confused, `...spiffing?`],
            npc => [Mood.happy, `Absolutely, top-hole! Well, can't stay and chat all day, dontchaknow! Ta-ta for now!`],
            player => [Mood.confused, `Erm... goodbye.`],
        ]),
    ],
} satisfies ContentPlugin;
