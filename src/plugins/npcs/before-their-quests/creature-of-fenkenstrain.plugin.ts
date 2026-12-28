import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { understandsGhosts } from '../morytania/ghostspeak';
import { plainTalk } from '../talk/plain-talk';

/**
 * The headless gardener of Fenkenstrain's castle, to somebody who has not begun Creature of Fenkenstrain: OSRS's Transcript:Gardener Ghost. The doctor is not
 * here: his first question is the quest's.
 *
 * UNVERIFIED (MF-191): that the words are of 2006 (both games have them, so of August 2007 or before), and the faces. A film of 2006 of the gardener would
 * settle them.
 */
export default {
    pluginId: 'rs:before_creature_of_fenkenstrain',
    hooks: [
        plainTalk('rs:gardener_ghost', player => [
            player => [Mood.quiz, `Who are you?`],
            ...(understandsGhosts(player)
                ? [npc => [Mood.neutral, `Oi'm the 'eadless gardener, mate.`]]
                : [text => `The Headless Gardener's neck twitches at you, but the lack of any head prevents him from speaking.`]),
        ]),
    ],
} satisfies ContentPlugin;
