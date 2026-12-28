import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Pirate Pete by the sea north of Port Phasmatys: OSRS's Transcript:Pirate Pete, in what he says to those he will not have for Rum Deal, which is how it
 * is for everybody as yet.
 *
 * UNVERIFIED (MF-188): that the words are of 2006 (both games have them, so of August 2007 or before), and the faces. A film of 2006 of him would settle them.
 */
export default {
    pluginId: 'rs:before_rum_deal',
    hooks: [
        plainTalk('rs:pirate_pete', [
            player => [Mood.happy, `Hello there!`],
            npc => [Mood.happy, `Mornin'.`],
            player => [Mood.quiz, `Got any quests?`],
            npc => [
                Mood.neutral,
                `I may have a quest, but you don't look like you'd be able to handle the kind of monsters I have problems with.`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
