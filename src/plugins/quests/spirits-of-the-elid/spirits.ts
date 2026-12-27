import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, isDone, reaches, stageOf } from './stages';

/**
 * Nirrie, Tirrie and Hallak by their lake, who finish each other's sentences: OSRS 1788, t5297 to t5317, and what was not asked there 3023, t965 to t2025, with their
 * faces and with each sentence broken where they break it. The rest is the OSRS wiki's transcript of the quest (16 December 2026).
 *
 * UNVERIFIED (SE-A): the faces of what is not in the recordings, which are ours. A recording or a film of those talks would settle them.
 */
export const SPIRITS = ['rs:nirrie', 'rs:tirrie', 'rs:hallak'];

type Choice = [text: string, tree: DialogueTree];

const GIVE_IT_BACK = 'Give Nardah its water back!';

const eachOthersSentences: Choice = [
    'Wow how do you finish each others sentences like that?',
    [
        player => [Mood.shock, 'Wow how do you finish each others sentences like that?'],
        nirrie => [Mood.neutral, 'We are a gestalt entity. We each have our own body, but our minds'],
        tirrie => [Mood.neutral, 'are united and we all think as one. Well except when Hallak doth leaveth'],
        nirrie => [Mood.neutral, 'the toilet seat up.'],
        hallak => [Mood.angry, "That's the way it's meant to be!"],
        nirrie => [Mood.neutral, "Ok we're a mostly gestalt entity. We each have own body, but"],
        hallak => [Mood.neutral, "our minds are united, except for some parts which aren't. We mostly"],
        tirrie => [Mood.neutral, 'think as one.'],
        player => [Mood.neutral, "That doesn't really have the same ring to it."],
    ],
];

const moreOfElidinis = (player: Player): Choice => [
    'Tell me more of Elidinis.',
    [
        player => [Mood.neutral, 'Tell me more of Elidinis.'],
        nirrie => [
            Mood.happy,
            'Elidinis is one of a group of gods, known as the Menaphite Pantheon. She is wife of their leader Tumeken. She is the Menaphite goddess of growth and fertility and goddess of the river.',
        ],
        ...(isDone(player) ? [] : [(options: unknown) => [...eachOthersSentences, ...demands(player), ...emissary(player)]]),
    ],
];

const whatBeings = (player: Player): Choice => [
    'What manner of beings are you?',
    [
        player => [Mood.quiz, 'What manner of beings are you?'],
        nirrie => [
            Mood.neutral,
            "We are the spirits of the river Elid, many ages ago we used to be mindless wandering spirits, with little mind or purpose, we were here even in the first age. Then great Elidinis came to the desert and bound us to her river, we've ",
        ],
        tirrie => [
            Mood.neutral,
            'become one with the river and over the centuries become full of the power of Elidinis that was in her river. We are now her trusted guardians of the Elid, we can control the river and anything which happens near the river we know about.',
        ],
        options => [
            ...eachOthersSentences,
            ...(isDone(player) ? [] : [...demands(player), ...notSoEasy(), ...emissary(player)]),
            ...moreOfElidinis(player),
        ],
    ],
];

/** Not a short one. */
const nardarine: DialogueTree = [
    player => [Mood.happy, 'Yes I would like to hear this story.'],
    tirrie => [
        Mood.neutral,
        'Nardarine came from a town towards the north side of the desert which does not exist today. This was in the third age in the time thou callest',
    ],
    hallak => [
        Mood.neutral,
        'the God Wars. Her town was once controlled by Saradomin, but there was a great battle there between Saradominist and Zamorakian forces which pretty much levelled the town',
    ],
    nirrie => [
        Mood.neutral,
        'to the ground. Most of the human citizens perished. Nardarine had the wisdom to escape into the desert before the fighting got really serious and thus survived. However she found herself wandering lost and alone in',
    ],
    tirrie => [
        Mood.neutral,
        'the desert. She prayed to Saradomin for help, but Saradomin was too concerned with the loss of a strategic outpost to worry about the fate of one small human. Nardarine had wandered towards the realm of',
    ],
    hallak => [
        Mood.neutral,
        "the Menaphite God Pantheon. Elidinis heard the prayers of Nardarine, she took pity on the wandering human and came unto her with water. 'Oh great goddess' exclaimed Nardarine 'I wish not to be involved more in",
    ],
    nirrie => [
        Mood.neutral,
        "the wars of the gods for they have caused me so much hardship already, I wish only for a quiet life somewhere'. Elidinis replied 'I will grant this unto thee on the condition that thou swearest to forever pay fealty and",
    ],
    tirrie => [
        Mood.neutral,
        "homage to me and I grant this also unto thine descendents as long as they too will pay an oath of fealty and homage to me'. Nardarine said 'If you would grant me a safe home, with a",
    ],
    hallak => [
        Mood.neutral,
        "supply of food and water, then I would surely do this for it is more than any other God would seem to do for me'. Then Elidinis made",
    ],
    nirrie => [Mood.neutral, 'a spring of water appear at Nardarines feet and brought stone from below the sand so that she'],
    tirrie => [
        Mood.neutral,
        'might have something to build with. She called forth camels which have many uses and taste good in kebabs. She then provided Nardarine with a statuette in her image to worship. Nardarine built up her home. Over',
    ],
    hallak => [
        Mood.neutral,
        "time more refugees from the God Wars found Nardarine's home. Nardarine let them stay with her as long as they did make the same oath as her. Hence the town of Nardah was born and Nardarine lived the rest",
    ],
    nirrie => [
        Mood.neutral,
        'of her days in the peacefulness that she craved. The oath was passed down the generations for many ages, but now seemeth to be forgotten. Now maybe thou canst see why we are not best pleased.',
    ],
    player => [Mood.happy, 'That does make some sense.'],
];

/** Asked before the quest is done and after it, with some words changed (3023, t1832; the transcript). Before, the story leads to the quest's own question. */
const otherTowns = (player: Player): Choice => {
    const isOver = isDone(player);
    return [
        isOver ? "Don't many other towns not follow Elidinis?" : "Don't many other towns not follow Elidinis though?",
        [
            player => [
                Mood.quiz,
                `Don't many other towns not follow Elidinis though? Why ${isOver ? 'did you pick' : 'pick'} on Nardah specifically?`,
            ],
            tirrie => [
                Mood.neutral,
                `${isOver ? 'It is true many do not follow Elidinis' : 'This is the truth'}, but there is more to the story than that. The answers`,
            ],
            hallak => [
                Mood.neutral,
                'lie in the story of Nardarine. Wouldst thou likest to hear the telling of this tale? It is not a short one.',
            ],
            options => [
                'Yes I would like to hear this story.',
                [...nardarine, ...(isOver ? [] : whatCanBeDone(player)[1])],
                ...(isOver ? ['Maybe another day.', [(player: unknown) => [Mood.neutral, 'Maybe another day.']]] : whatCanBeDone(player)),
            ],
        ],
    ];
};

const whatCanBeDone = (player: Player): Choice => [
    'Is there anything they can do to get their fountain working again?',
    [
        player => [Mood.quiz, 'Is there anything they can do to get their fountain working again?'],
        nirrie => [
            Mood.neutral,
            'I do not know. The Saradominist priest persuaded the people of Nardah to throw away a statuette of Elidinis which was in the temple. As long as they do not have that image of Elidinis to pray to, then we must consider them turned away from her and the curse shalt stand.',
        ],
        player => [Mood.neutral, "Well that's all very interesting, I wonder what the people of Nardah will think of this."],
        execute(() => reaches(player, Stage.heardTheSpirits)),
    ],
];

const emissary = (player: Player): Choice => [
    'I come as an emissary from the people of Nardah.',
    [
        player => [
            Mood.neutral,
            'I come as an emissary from the people of Nardah. Their fountain has dried up and water they bring from the river dries up. What advice can you give on this matter?',
        ],
        nirrie => [
            Mood.neutral,
            "How unusual, that the one who would come unto us on this issue isn't even from Nardah. Yes, it was indeed we",
        ],
        hallak => [Mood.neutral, 'who have withheld their water from them.'],
        player => [Mood.quiz, 'Was this due to the death of the Saradominist priest as the towns people think?'],
        nirrie => [Mood.shifty, 'No that also was our doing!'],
        hallak => [Mood.angry, 'He did not respect our ways and the ways of the desert! He did not respect the ways of Elidinis!'],
        nirrie => [
            Mood.angry,
            'He came preaching the ways of Saradomin. Which is all well and good, but he also did turneth them from the path of the desert gods, especially Elidinis. Elidinis is happy to share the worship of followers, indeed Elidinis was allied with Saradomin many ages past. Saradominist mages even gave us those golems you met as a diplomatic gesture, so you can see we have been on good terms. However this is an outrage.',
        ],
        ...hearsWhy(player),
    ],
];

/** What is left to ask once they have said that it was they. */
const hearsWhy = (player: Player): DialogueTree => [
    options => [
        ...whatCanBeDone(player),
        "Hey you've stopped finishing each others sentences.",
        [
            player => [Mood.shock, "Hey you've stopped finishing each others sentences!"],
            nirrie => [Mood.neutral, 'That seems to be something which happens when we get emotional'],
            hallak => [Mood.neutral, 'We are'],
            tirrie => [Mood.neutral, 'calmer now though.'],
            leadTo(hearsWhy),
        ],
        ...otherTowns(player),
    ],
];

const NO_TIME = "I haven't time for this nonsense.";
const isInARush: DialogueTree = [
    player => [Mood.angry, NO_TIME],
    nirrie => [Mood.neutral, 'Well we know ye mortals are always in a rush with'],
    tirrie => [Mood.neutral, "your very busy little lives. We'd better let thee get on. We"],
    hallak => [Mood.neutral, 'enjoyed thy visit.'],
];

const demands = (player: Player): Choice => [
    GIVE_IT_BACK,
    [
        player => [Mood.angry, GIVE_IT_BACK],
        nirrie => [Mood.angry, 'This little one doth come blundering into our abode making demands, with no thought for'],
        tirrie => [Mood.angry, 'diplomacy or decorum.'],
        ...isBlunt(player),
    ],
];

const isBlunt = (player: Player): DialogueTree => [
    options => [
        ...emissary(player),
        'Who are you calling little?',
        [
            player => [Mood.angry, 'Who are you calling little?'],
            nirrie => [Mood.neutral, 'You are little in power compared to us.'],
            leadTo(isBlunt),
        ],
        'Just tell me what it takes to get Nardah some water.',
        [
            player => [Mood.angry, 'Just tell me what it takes to get Nardah some water.'],
            tirrie => [Mood.neutral, 'Thou shouldst calm down, getting worked up like that will not help thee.'],
            options => [
                ...emissary(player),
                "Tell me what I need and I'll leave.",
                [
                    player => [Mood.angry, "Tell me what I need and I'll leave."],
                    tirrie => [Mood.neutral, "Well maybe we're not that desperate for thee to leave."],
                    options => [
                        ...emissary(player),
                        "Look you don't want me to get annoyed.",
                        [
                            player => [Mood.angry, "Look you don't want me to get annoyed."],
                            nirrie => [Mood.neutral, "That's a shame because thou art annoyed already."],
                            options => [
                                ...emissary(player),
                                "Oh yes I'm annoyed, now give them their water.",
                                [
                                    player => [Mood.angry, "Oh yes I'm annoyed, now give them their water."],
                                    nirrie => [Mood.neutral, 'You know thou art really not skilled at diplomacy.'],
                                    options => [...emissary(player), NO_TIME, isInARush],
                                ],
                                NO_TIME,
                                isInARush,
                            ],
                        ],
                        NO_TIME,
                        isInARush,
                    ],
                ],
                NO_TIME,
                isInARush,
            ],
        ],
    ],
];

const notSoEasy = (): Choice => [
    "Yes, it wasn't so easy getting in here.",
    [
        player => [Mood.neutral, "Yes, it wasn't so easy getting in here. Why have you made it so tough? You must really not like guests."],
        nirrie => [
            Mood.neutral,
            'We are powerful spirits with direct contact to the great goddess Elidinis, we do not need to be bothered by the trifles of',
        ],
        tirrie => [Mood.neutral, 'each and every human. This way only those of much resource and intellect, may gain audience with us.'],
        leadTo(asksThem),
    ],
];

/** The menu each answer comes back to until the quest's own question is asked. */
const asksThem = (player: Player): DialogueTree => [
    options => [
        eachOthersSentences[0],
        [...eachOthersSentences[1], leadTo(asksThem)],
        ...demands(player),
        ...notSoEasy(),
        ...emissary(player),
        ...whatBeings(player),
    ],
];

const strangersTalk = (player: Player): DialogueTree => [
    nirrie => [Mood.neutral, 'What brings thee to our domain? It has been a long time since'],
    tirrie => [Mood.neutral, 'we have seen any of your kind. Thou art not even'],
    hallak => [Mood.neutral, 'one of the desert peoples!'],
    ...asksThem(player),
];

const backAlready: DialogueTree = [
    hallak => [Mood.neutral, 'Thou art back already?'],
    options => [
        GIVE_IT_BACK,
        [
            player => [Mood.angry, GIVE_IT_BACK],
            hallak => [
                Mood.angry,
                'I thought we had been through this already. You are not in any position to make such demands. As long as they do not have their statuette of Elidinis to pray to, then we',
            ],
            tirrie => [Mood.neutral, 'must consider them turned away from her and the curse shalt stand.'],
        ],
        "Yes, it's nice and cool here.",
        [player => [Mood.happy, "Yes, it's nice and cool here."], hallak => [Mood.happy, 'That it is, praise the power of Elidinis.']],
        'What did the townspeople need to do again?',
        [
            player => [Mood.quiz, 'What did the townspeople need to do again?'],
            nirrie => [Mood.neutral, 'As long as they do not have their statuette of Elidinis to pray to, then we'],
            tirrie => [Mood.neutral, 'must consider them turned away from her and the curse shalt stand.'],
        ],
    ],
];

const thanksTalk = (player: Player): DialogueTree => [
    player => [Mood.happy, 'Well I got the people of Nardah their statuette back.'],
    nirrie => [Mood.happy, 'We noticed and removed the curse. Hopefully they'],
    tirrie => [Mood.neutral, 'will get the message and begin to follow Elidinis properly again.'],
    options => [...eachOthersSentences, ...whatBeings(player), ...otherTowns(player)],
];

export const talkToSpirits: npcInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player, ...SPIRITS.map(npc => ({ npc, key: npc.replace('rs:', '') }))],
        isDone(player) ? thanksTalk(player) : stageOf(player) >= Stage.heardTheSpirits ? backAlready : strangersTalk(player),
    );
};
