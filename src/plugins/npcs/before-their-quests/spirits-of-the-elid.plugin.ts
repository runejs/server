import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The people of Nardah, to somebody who has not begun Spirits of the Elid: OSRS's transcripts, each one's own. Awusah, Ghaslor and Shiratti are
 * the quest's own (quests/spirits-of-the-elid).
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006 (both games have them, so of August 2007 or before), and the faces. A film of 2006 in Nardah would
 * settle them.
 */
const notTheBestOfTimes: DialogueTree = [
    player => [Mood.neutral, `You don't look too happy.`],
    npc => [Mood.sad, `True. We've not fallen on the best of times here.`],
    player => [Mood.quiz, `Any way that I can help?`],
    npc => [
        Mood.neutral,
        `Possibly. I'd go talk to Awusah the Mayor of Nardah. He's in the big house on the east side of the town square.`,
    ],
];

export default {
    pluginId: 'rs:before_spirits_of_the_elid',
    hooks: [
        plainTalk(
            ['rs:habibah', 'rs:meskhenet'],
            [player => [Mood.happy, `Good day to you.`], npc => [Mood.sad, `Hello.`], leadTo(() => notTheBestOfTimes)],
        ),
        plainTalk('rs:zahra', [npc => [Mood.sad, `Hello.`], leadTo(() => notTheBestOfTimes)]),
    ],
} satisfies ContentPlugin;
