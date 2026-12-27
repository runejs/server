import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Aristarchus in the desert south of Pollnivneach, to somebody who has not begun Enakhra's Lament: OSRS's Transcript:Aristarchus.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the faces. A film of 2006 of him would settle them.
 */
export default {
    pluginId: 'rs:before_enakhras_lament',
    hooks: [
        plainTalk('rs:aristarchus', [
            npc => [Mood.neutral, `I'm sorry, but I'm currently doing some research. Could you talk to me later, please?`],
            player => [Mood.neutral, `Okay then.`],
        ]),
    ],
} satisfies ContentPlugin;
