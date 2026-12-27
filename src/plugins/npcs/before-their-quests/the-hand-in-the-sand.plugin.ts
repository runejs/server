import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Guard Captain in Yanille's inn and Reeso of Rellekka, to somebody who has not begun The Hand in the Sand: OSRS's transcripts, each one's own. Bert's
 * first talk is the quest's; Blaec stands where nobody gets yet.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and the faces. A film of 2006 of either would settle them.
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
    ],
} satisfies ContentPlugin;
