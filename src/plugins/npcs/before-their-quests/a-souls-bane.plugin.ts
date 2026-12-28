import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Launa by the rift near the digsite, to somebody who has not begun A Soul's Bane: OSRS's Transcript:A Soul's Bane. To look for her family is the quest's to offer.
 *
 * UNVERIFIED (MF-191): that the words are of 2006 (both games have 9 of its 11 sentences, so of August 2007 or before), and the faces. A film of 2006 of her
 * would settle them.
 */
export default {
    pluginId: 'rs:before_a_souls_bane',
    hooks: [
        plainTalk('rs:launa', [
            player => [Mood.happy, `Hi there.`],
            npc => [Mood.sad, `Hello.`],
            player => [Mood.quiz, `What's this big hole in the ground all about?`],
            npc => [
                Mood.sad,
                `Oh I wish I knew for sure... All I do know is that it opened seemingly by itself a few months ago. It was first discovered by the students over at the digsite, a few of which have gone down there but never returned.`,
            ],
            npc => [Mood.neutral, `They told me about it straight away.`],
            player => [Mood.quiz, `So why is it important to you?`],
            npc => [Mood.sad, `A few reasons, but I think the situation is beyond help now.`],
            player => [Mood.quiz, `What situation? Maybe I can help.`],
            npc => [Mood.sad, `I suppose it wouldn't hurt to tell you. I'm waiting to see my son Tolna. Don't suppose you've seen him?`],
            player => [Mood.quiz, `Your son, Tolna? I don't know, what does he look like?`],
            npc => [Mood.sad, `I don't really know.`],
            player => [Mood.confused, `You don't know what your own son looks like?`],
            npc => [
                Mood.sad,
                `No. You see, I haven't seen him for... for... 25 years now. He just ran away one day and never returned. I'm hoping he's down this rift as I know he headed in this direction. My husband went to look, but he hasn't`,
            ],
            npc => [Mood.sad, `returned for days.`],
        ]),
    ],
} satisfies ContentPlugin;
