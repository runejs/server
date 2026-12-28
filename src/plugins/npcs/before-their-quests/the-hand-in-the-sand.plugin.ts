import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { oneOf } from './one-of';

/**
 * The Guard Captain in Yanille's inn, Sandy of Brimhaven and Reeso of Rellekka, to somebody who has not begun The Hand in the Sand: OSRS's transcripts, each one's own. Bert's
 * first talk is the quest's; Blaec stands where nobody gets yet.
 *
 * UNVERIFIED (MF-188, MF-191): that OSRS's words are those of 2006 (both games have them, so of August 2007 or before), how often Sandy says which, and the
 * faces. A film of 2006 of any of them would settle them.
 */
export default {
    pluginId: 'rs:before_the_hand_in_the_sand',
    hooks: [
        plainTalk('rs:guard_captain', [
            player => [Mood.neutral, `Excuse me...`],
            npc => [Mood.drunk, `I don' need a hand drinkin me beer, go 'way!`],
            player => [Mood.confused, `But...`],
            npc => [Mood.drunk, `Talk to tha' hand coz thish face ain't lishtnin'!`],
        ]),
        plainTalk('rs:reeso', [npc => [Mood.neutral, `I cannot speak to you outerlander! Talk to Brundt, the Chieftain!`]]),
        plainTalk('rs:sandy', () =>
            oneOf<DialogueTree>([
                [npc => [Mood.happy, `Nice day for sand isn't it?`]],
                [npc => [Mood.happy, `Sand is yellow, Sand is grand, Sand puts money, In my hand!`]],
                [
                    npc => [Mood.happy, `I'm Sandy of Sandy's Sand Corp, are you in the sand business?`],
                    player => [Mood.confused, `Errrr... no.`],
                    npc => [Mood.angry, `Then go away!`],
                ],
            ]),
        ),
    ],
} satisfies ContentPlugin;
