import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The monk by the Paterdomus, to somebody he takes for someone else, which is how it is for everybody before Devious Minds is built: OSRS's Transcript:Monk
 * (Devious Minds).
 *
 * UNVERIFIED (MF-191): that the words are of 2006, and the faces. A film of 2006 of him would settle them.
 */
export default {
    pluginId: 'rs:before_devious_minds',
    hooks: [
        plainTalk('rs:monk:3075', [
            npc => [Mood.neutral, `Excuse me... Oh, wait, I thought you were someone else.`],
            player => [Mood.happy, `No problem. Have a good day!`],
            npc => [Mood.happy, `And yourself.`],
        ]),
    ],
} satisfies ContentPlugin;
