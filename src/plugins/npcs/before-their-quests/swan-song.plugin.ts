import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Devin Mendelberg by the river under Eagles' Peak, to somebody who has not begun Swan Song: OSRS's Transcript:Devin Mendelberg.
 *
 * UNVERIFIED (MF-188): that the words are of 2006 (both games have them, so of August 2007 or before), and the faces. A film of 2006 of Devin would settle
 * them.
 */
export default {
    pluginId: 'rs:before_swan_song',
    hooks: [
        plainTalk('rs:devin_mendelberg', [
            player => [Mood.happy, `Good morning.`],
            npc => [Mood.sad, `Sorry, but this is NOT a good morning!`],
            player => [Mood.quiz, `Why, what's the matter?`],
            npc => [Mood.sad, `I'm going to lose my job!`],
            player => [Mood.quiz, `What have you done to deserve that?`],
            npc => [
                Mood.angry,
                `Nothing! But the Piscatoris Fishing Colony is going to go out of business, and I'll have to go back to the east.`,
            ],
            player => [Mood.sad, `Oh dear.`],
            npc => [
                Mood.neutral,
                `If you want to help, you can get Kathy to take you up to the Colony. Herman's looking for someone to run an important errand for him.`,
            ],
            player => [Mood.neutral, `I'll bear it in mind.`],
        ]),
    ],
} satisfies ContentPlugin;
