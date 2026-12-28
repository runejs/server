import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import {
    type Colour,
    LETTER,
    QUEST_ID,
    STAMPED_LETTER,
    Stage,
    TROWEL,
    carries,
    goesFrom,
    isDone,
    stageOf,
    stateOf,
    update,
} from './stages';

/** The examiners and their three exams: examiner.rs2. */

interface Question {
    asks: string;
    /** Whose answer it is, what it is, and which in the menu; until it is told, another stands first in its stead. */
    known: Colour;
    right: string;
    place: number;
    instead: string;
    wrong: [string, string];
}
interface Exam {
    opens: DialogueTree;
    questions: [Question, Question, Question];
    closes: DialogueTree;
    /** Her word for none right, for one and for two. */
    fails: [DialogueTree, DialogueTree, DialogueTree];
    passes: DialogueTree;
    prize: string[];
}
const NEXT = examiner => [Mood.neutral, `Okay, next question...`];

export const EXAMS: Record<number, Exam> = {
    [Stage.firstExam]: {
        opens: [examiner => [Mood.happy, `Okay, we will start with the first exam: Earth Sciences level 1 - Beginner.`]],
        questions: [
            {
                asks: `Question 1 - Earth Sciences overview. Can you tell me what Earth Sciences is?`,
                known: 'green',
                right: `The study of the earth, its contents and history.`,
                place: 0,
                instead: `The study of gardening, planting and fruiting vegetation.`,
                wrong: [`The study of planets and the history of the worlds.`, `The combination of archaeology and vegetarianism.`],
            },
            {
                asks: `Earth Sciences level 1, question 2 - Eligibility. Can you tell me which people are allowed to use the digsite?`,
                known: 'orange',
                right: `All that have passed the appropriate Earth Sciences exam.`,
                place: 2,
                instead: `Magic users, miners and their escorts.`,
                wrong: [`Professors, students and workmen only.`, `Local residents, contractors and small pink fish.`],
            },
            {
                asks: `Earth Sciences level 1, question 3 - Health and safety. Can you tell me the proper safety points when working on a digsite?`,
                known: 'purple',
                right: `Gloves and boots to be worn at all times; proper tools must be used.`,
                place: 1,
                instead: `Heat-resistant clothing to be worn at all times.`,
                wrong: [
                    `Rubber chickens to be worn on the head at all times.`,
                    `Protective clothing to be worn; tools kept away from site.`,
                ],
            },
        ],
        closes: [
            examiner => [Mood.neutral, `That concludes the exam for Earth Sciences level 1.`],
            examiner => [Mood.happy, `Let's see how you did...`],
        ],
        fails: [
            [
                examiner => [Mood.angry, `Oh deary me! This is appalling, none correct at all! I suggest you go and study properly.`],
                player => [Mood.sad, `Oh dear...`],
                examiner => [
                    Mood.neutral,
                    `Why don't you use the resources here? There are books and the researchers, and you could even ask other students who are also studying for these exams.`,
                ],
            ],
            [
                examiner => [Mood.neutral, `You got 1 question correct. Better luck next time.`],
                player => [Mood.bored, `Oh bother!`],
                examiner => [Mood.neutral, `Do some more research. I'm sure other students could help you out.`],
            ],
            [
                examiner => [Mood.neutral, `You got 2 questions correct. Not bad, just a little more revision needed.`],
                player => [Mood.neutral, `Oh well...`],
            ],
        ],
        passes: [
            examiner => [Mood.neutral, `You got all the questions correct. Well done!`],
            player => [Mood.neutral, `Hey! Excellent!`],
            examiner => [
                Mood.neutral,
                `You have now passed the Earth Sciences level 1 general exam. Here is your certificate to prove it. You also get a decent trowel to dig with. Of course, you'll want to get studying for your next exam now!`,
            ],
        ],
        prize: [TROWEL, 'rs:level_1_certificate'],
    },
    [Stage.secondExam]: {
        opens: [
            examiner => [Mood.neutral, `Okay, this is the next part of the Earth Sciences exam: Earth Sciences level 2 - Intermediate.`],
        ],
        questions: [
            {
                asks: `Question 1 - Sample transportation. Can you tell me how we transport samples?`,
                known: 'orange',
                right: `Samples taken in rough form; kept only in sealed containers.`,
                place: 2,
                instead: `Samples cut and cleaned before transportation.`,
                wrong: [`Samples ground and suspended in an acid solution.`, `Samples to be given to the melon-collecting monkey.`],
            },
            {
                asks: `Earth Sciences level 2, question 2 - Handling of finds. What is the proper way to handle finds?`,
                known: 'purple',
                right: `Finds must be carefully handled, and gloves worn.`,
                place: 0,
                instead: `Finds must not be handled by anyone.`,
                wrong: [`Finds to be given to the site workmen.`, `Drop them on the floor and jump on them.`],
            },
            {
                asks: `Earth Sciences level 2, question 3 - Rock pick usage. Can you tell me the proper use for a rock pick?`,
                known: 'green',
                right: `Always handle with care; strike cleanly on its cleaving point.`,
                place: 1,
                instead: `Strike rock repeatedly until powdered.`,
                wrong: [
                    `Rock pick must be used flat and with a strong force.`,
                    `Rock picks are to be used to milk cows on a rainy morning.`,
                ],
            },
        ],
        closes: [
            examiner => [Mood.neutral, `Okay, that concludes the level 2 Earth Sciences exam.`],
            examiner => [Mood.neutral, `Let me add up your total..`],
        ],
        fails: [
            [
                examiner => [Mood.angry, `No, no, no! This will not do. They are all wrong; start again!`],
                player => [Mood.sad, `Oh no!`],
                leadTo(player => [
                    examiner => [Mood.neutral, `More studying for you my ${player.appearance.gender === 0 ? 'boy' : 'girl'}.`],
                ]),
            ],
            [
                examiner => [Mood.neutral, `You got 1 question correct. At least it's a start.`],
                player => [Mood.bored, `Oh well...`],
                examiner => [Mood.neutral, `Get out and explore the digsite, talk to people and learn!`],
            ],
            [
                examiner => [Mood.neutral, `You got 2 questions correct. Not too bad, but you can do better...`],
                player => [Mood.neutral, `Nearly got it.`],
            ],
        ],
        passes: [
            examiner => [Mood.neutral, `You got all the questions correct, well done!`],
            player => [Mood.neutral, `Great, I'm getting good at this.`],
            examiner => [
                Mood.neutral,
                `You have now passed the Earth Sciences level 2 intermediate exam. Here is your certificate. Of course, you'll want to get studying for your next exam now!`,
            ],
        ],
        prize: ['rs:level_2_certificate'],
    },
    [Stage.thirdExam]: {
        opens: [
            examiner => [Mood.neutral, `Attention, this is the final part of the Earth Sciences exam: Earth Sciences level 3 - Advanced.`],
        ],
        questions: [
            {
                asks: `Question 1 - Sample preparation. Can you tell me how we prepare samples?`,
                known: 'purple',
                right: `Samples cleaned, and carried only in specimen jars.`,
                place: 0,
                instead: `Samples may be mixed together safely.`,
                wrong: [`Sample types catalogued and carried by hand only.`, `Samples to be spread thickly with mashed banana.`],
            },
            {
                asks: `Earth Sciences level 3, question 2 - Specimen brush use. What is the proper way to use a specimen brush?`,
                known: 'green',
                right: `Brush carefully and slowly using short strokes.`,
                place: 0,
                instead: `Brush quickly using a wet brush.`,
                wrong: [`Dipped in glue and stuck to a sheep's back.`, `Brush quickly and with force.`],
            },
            {
                asks: `Earth Sciences level 3, question 3 - Advanced techniques. Can you describe the technique for handling bones?`,
                known: 'orange',
                right: `Handle bones very carefully and keep them away from other samples.`,
                place: 2,
                instead: `Bones must not be taken from the digsite.`,
                wrong: [`Feed to hungry dogs.`, `Bones to be ground and tested for mineral content.`],
            },
        ],
        closes: [
            examiner => [Mood.neutral, `Okay, that concludes the level 3 Earth Sciences exam.`],
            examiner => [Mood.neutral, `Let me add up the results..`],
        ],
        fails: [
            [
                examiner => [
                    Mood.angry,
                    `I cannot believe this! Absolutely none right at all. I doubt you did any research before you took this exam...`,
                ],
                player => [Mood.sad, `Ah... Yes... Erm... I think I had better go and revise first!`],
            ],
            [examiner => [Mood.neutral, `You got 1 question correct. Try harder!`], player => [Mood.bored, `Oh bother!`]],
            [
                examiner => [Mood.neutral, `You got 2 questions correct. A little more study and you will pass it.`],
                player => [Mood.neutral, `I'm nearly there...`],
            ],
        ],
        passes: [
            examiner => [Mood.neutral, `You got all the questions correct, well done!`],
            player => [Mood.neutral, `Hooray!`],
            examiner => [
                Mood.neutral,
                `Congratulations! You have now passed the Earth Sciences level 3 exam. Here is your level 3 certificate.`,
            ],
            player => [Mood.neutral, `I can dig wherever I want now!`],
            examiner => [
                Mood.neutral,
                `Perhaps you should use your newfound skills to find an artefact on the digsite that will impress the archaeological expert.`,
            ],
        ],
        prize: ['rs:level_3_certificate'],
    },
};

/** What the menu of a question has for the player, in its order. */
export const answersTo = (player: Player, { known, right, place, instead, wrong }: Question): string[] => {
    if (!stateOf(player).told.includes(known)) {
        return [instead, ...wrong];
    }
    const menu: string[] = [...wrong];
    menu.splice(place, 0, right);
    return menu;
};

const givesPrize = (player: Player, stage: number): void => {
    goesFrom(player, stage, stage + 1);
    update(player, { asked: [], told: [] });
    EXAMS[stage].prize.forEach(key => giveOrDrop(player, { itemId: gameId(key), amount: 1 }));
};

/** The whole of an exam in one sitting: nothing is passed or lost by whoever leaves it before the last answer. */
const sits =
    (stage: number) =>
    (player: Player): DialogueTree => {
        const { opens, questions, closes, fails, passes } = EXAMS[stage];
        let correct = 0;
        const asksOne = (question: Question, nth: number): DialogueTree => [
            ...(nth ? [NEXT] : []),
            examiner => [Mood.neutral, question.asks],
            options =>
                answersTo(player, question).flatMap(answer => [
                    answer,
                    [
                        player => [Mood.neutral, answer],
                        execute(() => {
                            correct += answer === question.right ? 1 : 0;
                        }),
                    ],
                ]),
        ];
        return [
            ...opens,
            ...questions.flatMap(asksOne),
            ...closes,
            leadTo(() => (correct === questions.length ? [execute(() => givesPrize(player, stage)), ...passes] : fails[correct])),
        ];
    };

const LOST_TROWEL = `I have lost my trowel.`;
const lostTrowel = (player: Player): DialogueTree => [
    player => [Mood.sad, LOST_TROWEL],
    ...(carries(player, TROWEL)
        ? [examiner => [Mood.angry, `Really? Look in your backpack and make sure first.`]]
        : [
              execute(() => giveOrDrop(player, { itemId: gameId(TROWEL), amount: 1 })),
              examiner => [Mood.neutral, `Deary me... That was a good one as well. It's a good job I have another. Here you go...`],
          ]),
];

const BEGINS: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    examiner => [
        Mood.neutral,
        `Ah hello there! I am the resident lecturer on antiquities and artefacts. I also set the Earth Sciences exams.`,
    ],
    player => [Mood.neutral, `Earth Sciences?`],
    examiner => [
        Mood.neutral,
        `That is right dear, the world of RuneScape holds many wonders beneath its surface. Students come to me to take exams so that they may join in on the archaeological dig going on just north of here.`,
    ],
    player => [Mood.neutral, `So if they don't pass the exams they can't dig at all?`],
    examiner => [
        Mood.neutral,
        `That's right! We have to make sure that students know enough to be able to dig safely and not damage the artefacts.`,
    ],
    options => [
        `Can I take an exam?`,
        [
            player => [Mood.neutral, `Can I take an exam?`],
            leadTo(player => [
                execute(() => {
                    if (stageOf(player) === Stage.notStarted) {
                        giveOrDrop(player, { itemId: gameId(LETTER), amount: 1 });
                        player.setQuestProgress(QUEST_ID, Stage.needsStamp);
                    }
                }),
            ]),
            examiner => [Mood.neutral, `You can if you get this letter stamped by the Curator of Varrock's museum.`],
            player => [Mood.neutral, `Why's that then?`],
            examiner => [
                Mood.neutral,
                `Because he is a very knowledgeable man and employs our archaeological expert. I'm sure he knows a lot about your exploits and can judge whether you'd make a good archaeologist or not.`,
            ],
            examiner => [Mood.neutral, `Besides, the museum contributes funds to the dig.`],
            player => [Mood.quiz, `But why are you writing the letter? Shouldn't he?`],
            examiner => [Mood.neutral, `He's also a very busy man, so I write the letters and he just stamps them if he approves.`],
            player => [Mood.neutral, `Oh, I see. I'll ask him if he'll approve me, and bring my stamped letter back here. Thanks.`],
        ],
        `Interesting...`,
        [
            player => [Mood.neutral, `Interesting...`],
            examiner => [Mood.neutral, `You could gain much with an understanding of the world below.`],
        ],
    ],
];

const lostLetter = (player: Player): DialogueTree => {
    if (carries(player, LETTER)) {
        return [examiner => [Mood.confused, `Oh now come on. You have it with you!`]];
    }
    if (player.bank.has(LETTER)) {
        return [examiner => [Mood.confused, `You already have the letter in your bank.`]];
    }
    return [
        execute(() => giveOrDrop(player, { itemId: gameId(LETTER), amount: 1 })),
        examiner => [Mood.angry, `That was foolish. Take this one and don't lose it!`],
    ];
};
const awaitsLetter = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello.`],
    examiner => [Mood.happy, `Hello again.`],
    ...(carries(player, STAMPED_LETTER)
        ? [
              player => [Mood.happy, `Here is the stamped letter you asked for.`],
              execute(() => {
                  takeExactly(player, [STAMPED_LETTER, 1]);
                  goesFrom(player, Stage.needsStamp, Stage.firstExam);
              }),
              examiner => [Mood.happy, `Good good, we will begin the exam...`],
              leadTo(sits(Stage.firstExam)),
          ]
        : [
              examiner => [Mood.confused, `I am still waiting for your letter of recommendation.`],
              options => [
                  `I have lost the letter you gave me.`,
                  [player => [Mood.sad, `I have lost the letter you gave me.`], leadTo(lostLetter)],
                  `Alright I'll try and get it.`,
                  [
                      player => [Mood.neutral, `Alright, I'll try and get it.`],
                      examiner => [Mood.happy, `I am sure you won't get any problems. Speak to the Curator of Varrock's museum.`],
                  ],
              ],
          ]),
];

const AGAIN: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    examiner => [Mood.happy, `Hello again. Are you ready for another shot at the exam?`],
    options => [
        `Yes, I certainly am.`,
        [player => [Mood.happy, `Yes, I certainly am.`], leadTo(sits(Stage.firstExam))],
        `No, not at the moment.`,
        [player => [Mood.neutral, `No, not at the moment.`], examiner => [Mood.happy, `Okay, take your time if you wish.`]],
    ],
];

const nextOne = (greeting: string, ready: string, stage: number): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    examiner => [Mood.neutral, greeting],
    options => [
        ready,
        [player => [Mood.neutral, ready], leadTo(sits(stage))],
        `I am stuck on a question.`,
        [
            player => [Mood.confused, `I am stuck on a question.`],
            examiner => [
                Mood.bored,
                `Well, well, have you not been doing any studies? I am not giving you the answers, talk to the other students and remember the answers.`,
            ],
        ],
        `Sorry, I didn't mean to disturb you.`,
        [player => [Mood.neutral, `Sorry, I didn't mean to disturb you.`], examiner => [Mood.neutral, `Oh, no problem at all.`]],
        LOST_TROWEL,
        [leadTo(lostTrowel)],
    ],
];

const talk = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [
            examiner => [
                Mood.happy,
                `Hello there! My colleague tells me you helped to uncover a hidden altar to the god Zaros. A great scholar and archaeologist indeed! Good health and prosperity to you.`,
            ],
            options => [`Thanks!`, [player => [Mood.happy, `Thanks!`]], LOST_TROWEL, [leadTo(lostTrowel)]],
        ];
    }
    switch (stageOf(player)) {
        case Stage.notStarted:
            return BEGINS;
        case Stage.needsStamp:
            return awaitsLetter(player);
        case Stage.firstExam:
            return AGAIN;
        case Stage.secondExam:
            return nextOne(`Hi there!`, `I am ready for the next exam.`, Stage.secondExam);
        case Stage.thirdExam:
            return nextOne(`Ah, hello again.`, `I am ready for the last exam...`, Stage.thirdExam);
        default:
            return [
                examiner => [Mood.happy, `Well, what are you doing here? Get digging!`],
                ...(carries(player, TROWEL) ? [] : lostTrowel(player)),
            ];
    }
};

export const talkToExaminer = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'examiner' }], talk(player));
};

export const usesLetterOnExaminer = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    if (item.itemId === gameId(STAMPED_LETTER) && stageOf(player) === Stage.needsStamp) {
        await talkToExaminer({ player, npc } as NpcInteractionAction);
        return;
    }
    await dialogue(
        [player, { npc, key: 'examiner' }],
        [
            item.itemId === gameId(LETTER)
                ? examiner => [Mood.neutral, `I don't really want this back until it's been stamped!`]
                : examiner => [Mood.neutral, `You've already shown me that! Get digging!`],
        ],
    );
};

/** "Certificate of Qualification", with a place for the name. */
export const CERTIFICATES: Record<string, number> = {
    'rs:level_1_certificate': 440,
    'rs:level_2_certificate': 441,
    'rs:level_3_certificate': 444,
};
const NAME = 5;
export const looksAtCertificate = ({ player, itemDetails }: ItemInteractionAction): void => {
    const widgetId = CERTIFICATES[itemDetails.key];
    player.outgoingPackets.updateWidgetString(widgetId, NAME, player.displayName);
    player.interfaceState.openWidget(widgetId, { slot: 'screen' });
};
