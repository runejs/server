import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The people of Pollnivneach, to somebody who has not begun The Feud: OSRS's transcripts, each one's own, as Lost City 377 has none of them.
 * The kebab seller and the dyer, who trade at any time, are with the desert's people. The Menaphites, bandits and villagers of the town that go by
 * numbers (unnamed_1869 to 1903) are not here.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and the faces. A film of 2006 in Pollnivneach would settle them.
 */
const operatorsAnswers: DialogueTree = [
    options => [
        `Tell me about yourself.`,
        [
            player => [Mood.quiz, `Tell me about yourself.`],
            npc => [Mood.neutral, `That information is available on a need to know basis and right now, you don't need to know.`],
            leadTo(() => operatorAsksAgain),
        ],
        `Tell me about the other people in the town.`,
        [
            player => [Mood.quiz, `Tell me about the other people in the town.`],
            npc => [Mood.shifty, `Sheep, ready for the slau... hang on. I shouldn't be telling you that. Just forget I said anything.`],
            leadTo(() => operatorAsksAgain),
        ],
    ],
];

const operatorAsksAgain: DialogueTree = [
    npc => [Mood.quiz, `Can I help you with anything else?`],
    options => [
        `Yes I'd like to ask you about something else.`,
        [
            player => [Mood.neutral, `Yes I'd like to ask you about something else.`],
            npc => [Mood.quiz, `What do you want to know?`],
            leadTo(() => operatorsAnswers),
        ],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
    ],
];

const urchinKnows: DialogueTree = [
    options => [
        `The Menaphites`,
        [
            player => [Mood.quiz, `Tell me about the Menaphites.`],
            npc => [
                Mood.neutral,
                `They're a bad bunch, always starting fights down in the Asp and Snake. Word on the street is that they're led by some deranged priest. Nobody's ever seen them though - they do all their deals through Ali 'the`,
            ],
            npc => [
                Mood.neutral,
                `Operator'. I reckon they're up to something, but they're such a close knit group that little ever slips out.`,
            ],
            leadTo(() => urchinAsksAgain),
        ],
        `The bandits`,
        [
            player => [Mood.quiz, `Tell me about the bandits.`],
            npc => [
                Mood.neutral,
                `There's not much to say, really. They're just a group of local thugs led by the biggest and strongest amongst them. If they have any other plans, I don't know about it.`,
            ],
            leadTo(() => urchinAsksAgain),
        ],
        `The Mayor`,
        [
            player => [Mood.quiz, `Tell me about the Mayor.`],
            npc => [
                Mood.angry,
                `The mayor is a spineless coward! He never stands up to anybody. That's why the Menaphites are so strong now! He let them stay, and then they started causing trouble. When he realised his mistake, he hired a band`,
            ],
            npc => [
                Mood.angry,
                `of local thugs to drive them out, but they saw how weak he was and turned on us too. Now we've got bandits and Menaphites, and the mayor isn't doing anything!`,
            ],
            leadTo(() => urchinAsksAgain),
        ],
        `The town`,
        [
            player => [Mood.quiz, `Tell me about the town.`],
            npc => [
                Mood.neutral,
                `It's boring! We're not as big as Menaphos or as powerful as Al Kharid, and we've got a really nasty crime problem. It's no wonder so many grown-ups have left.`,
            ],
            leadTo(() => urchinAsksAgain),
        ],
    ],
];

const urchinAsksAgain: DialogueTree = [
    npc => [Mood.quiz, `Do you need any other information?`],
    options => [
        `Yes tell me about...`,
        [player => [Mood.neutral, `Yes, tell me about...`], leadTo(() => urchinKnows)],
        `No thanks.`,
        [
            player => [Mood.neutral, `No thanks.`],
            npc => [Mood.neutral, `Come back if you need any info about anything in the town.`],
            player => [Mood.happy, `I will do thanks.`],
        ],
    ],
];

export default {
    pluginId: 'rs:before_the_feud',
    hooks: [
        plainTalk('rs:ali_the_hag', [
            player => [Mood.happy, `Good day old hag.`],
            npc => [Mood.angry, `Old hag indeed! I have a name you know!`],
            player => [Mood.quiz, `Does it happen to be... Ali?`],
            npc => [
                Mood.neutral,
                `Oh, it's actually Alisha, but they let me move in anyway. Not many hags about these days, and beggars can't be choosers!`,
            ],
            player => [Mood.quiz, `So can I call you Al?`],
            npc => [Mood.happy, `Only if I can call you Betty!`],
            npc => [
                Mood.quiz,
                `Now what do you want from the old hag of Pollnivneach? Hexes? Curses? Eternal youth? Poisons? You name it, I can brew it.`,
            ],
            player => [Mood.neutral, `Actually I don't want any of that stuff, I'm new in town and I wanted to get to know the locals.`],
            npc => [Mood.angry, `I'm busy brewing potions, so if you disturb me again without reason, I will turn you into a frog!`],
            player => [Mood.scared, `Sorry! I won't let it happen again.`],
        ]),
        plainTalk('rs:ali_the_operator', [
            player => [Mood.happy, `Hello good sir.`],
            npc => [Mood.quiz, `What do you want?`],
            player => [Mood.neutral, `I'm new in town and wanted to get to know the locals.`],
            npc => [Mood.quiz, `What do you want to know?`],
            leadTo(() => operatorsAnswers),
        ]),
        plainTalk('rs:ali_the_snake_charmer', [
            player => [Mood.happy, `Wow, a snake charmer! Can I have a go? Can I have a go? Please?`],
            text => `The snake charmer is focusing intently on his music and doesn't seem to notice you.`,
        ]),
        plainTalk('rs:cowardly_bandit', [
            player => [Mood.happy, `Hello.`],
            npc => [Mood.quiz, `What do you want?`],
            player => [Mood.neutral, `Nothing really, I'm new to town and wanted to get to know the locals.`],
            npc => [Mood.neutral, `I'm too busy for chitchat. Come back if you have some business to discuss with us.`],
        ]),
        plainTalk('rs:drunken_ali', [
            npc => [Mood.drunk, `Ahh, a kind stranger. Get this old man another drink so that he may wet his throat and talk to you.`],
        ]),
        plainTalk('rs:street_urchin', [
            player => [Mood.happy, `Hello there little fellow.`],
            npc => [Mood.angry, `I'm not little and if you say that again I'll gut you.`],
            player => [Mood.neutral, `Easy there, I didn't mean to offend.`],
            npc => [Mood.quiz, `I'll let you off this once. Well what do you want? Information?`],
            player => [Mood.neutral, `Yes, tell me about...`],
            leadTo(() => urchinKnows),
        ]),
    ],
} satisfies ContentPlugin;
