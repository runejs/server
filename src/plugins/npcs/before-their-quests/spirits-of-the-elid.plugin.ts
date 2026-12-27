import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The people of Nardah, to somebody who has not begun Spirits of the Elid: OSRS's transcripts, each one's own. Awusah and Ghaslor are not here, of whom
 * they have nothing before it.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and the faces. A film of 2006 in Nardah would settle them.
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
        plainTalk('rs:shiratti_the_custodian', [
            options => [
                `Good day to you.`,
                [
                    player => [Mood.happy, `Good day to you.`],
                    npc => [
                        Mood.angry,
                        `Be Careful in here and don't touch anything! There's some old and valuable artefacts around here. Careless outsiders.. you're always coming in and making a mess of things!`,
                    ],
                    player => [Mood.neutral, `Ok calm down, I'm not going to touch anything.`],
                    npc => [Mood.neutral, `Yes, good don't.`],
                ],
                `What is this building?`,
                [
                    player => [Mood.quiz, `What is this building?`],
                    npc => [Mood.neutral, `This is our local shrine to She.`],
                    player => [Mood.quiz, `What do you mean by She?`],
                    npc => [
                        Mood.angry,
                        `Such ignorance! I suppose I should come to expect it. People are forgetting the old ways of the desert around here. But then.. What do those bureaucratic fools in Menaphos expect! If they're going to take so long to`,
                    ],
                    npc => [Mood.angry, `send us a new priestess of She. Do you know we haven't had one for five years now!`],
                    player => [Mood.confused, `Errm you still haven't told me what you mean by She.`],
                    npc => [
                        Mood.neutral,
                        `She! Otherwise know as Elidinis, Goddess of growth and fertility, Lady of the river, Wife of Tumeken, Flower of the desert, Mother of Icthlarin.`,
                    ],
                    player => [Mood.confused, `That all sounds very confusing, I might just call her Elidinis for short.`],
                ],
            ],
        ]),
    ],
} satisfies ContentPlugin;
