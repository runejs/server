import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { isDone as hasHelpedTrufitus } from '@plugins/quests/jungle-potion/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { QUEST_ID, Stage, Tamayu, Tiadeche, Tinsay, type Title, reach, stageOf, stateOf, update } from './stages';
import { boxShuts, saysMore, talk } from './talk';

/** Timfraku, chief of Tai Bwo Wannai, upstairs in his hut: tbwt_timfraku.rs2, with the choices about his village as recorded (OSRS 1102). */
const COINS = 'rs:coins';
const COINS_ON_SHOW = 'rs:coins:stack_1000';
const REWARD = 2000;
/** From "Timfraku appears to concentrate very deeply." to his next words (75 t3082 to 3086, 1102 t14801 to 14805). */
const CONCENTRATES = 3;

/**
 * As he thanks them by name, the recording has "Adventurer" (75 t5044) where Lost City has "Roving adventurer"; the others follow it.
 * UNVERIFIED (CQ-109): those three. A film or a recording of the end by an explorer, a wayfarer or a nobody would settle them.
 */
const NAMES: Record<Title, { says: string; elsewhere: string; asThanked: string }> = {
    adventurer: {
        says: 'I am a roving adventurer.',
        elsewhere: 'Well then adventurer, you would do better to rove elsewhere.',
        asThanked: 'Adventurer',
    },
    explorer: {
        says: 'I am a travelling explorer.',
        elsewhere: 'Well then explorer, you would do better to travel elsewhere.',
        asThanked: 'Explorer',
    },
    wayfarer: {
        says: 'I am a wandering wayfarer.',
        elsewhere: 'Well then wayfarer, you would do better to wander elsewhere.',
        asThanked: 'Wayfarer',
    },
    nobody: {
        says: "Who me? Oh I'm just a nobody.",
        elsewhere: 'Well then NoBody, you would do better to go elsewhere.',
        asThanked: 'Nobody',
    },
};
const TITLES = Object.keys(NAMES) as Title[];

const whoDares: DialogueTree = [
    timfraku => [Mood.angry, `I am the Chief of Tai Bwo Wannai Village! Who dares set foot in my hut?`],
    options => TITLES.flatMap(title => [NAMES[title].says, [leadTo(player => namesThemselves(player, title))]]),
];

const namesThemselves = (player: Player, title: Title): DialogueTree => {
    update(player, { title });
    return [
        player => [Mood.neutral, NAMES[title].says],
        timfraku => [Mood.neutral, NAMES[title].elsewhere],
        execute(() => reach(player, Stage.spokeToTimfraku)),
        options =>
            hasHelpedTrufitus(player)
                ? [...STAYS_OR_GOES, `Trufitus sent me.`, [leadTo(trufitusSentMe)], `Ask about Village.`, [leadTo(village)]]
                : STAYS_OR_GOES,
    ];
};

const asksTooMuch: DialogueTree[number] = timfraku => [Mood.angry, `You ask too many questions. Now begone!`];

const STAYS_OR_GOES = [
    `Why should I leave?`,
    [
        player => [Mood.happy, `Why should I leave?`],
        timfraku => [Mood.neutral, `This place has been cursed. Our people have angered the gods and have fled the village.`],
        options => [
            `Where is this place?`,
            [player => [Mood.quiz, `Where is this place?`], asksTooMuch],
            `Who are the gods?`,
            [player => [Mood.quiz, `Who are the gods?`], asksTooMuch],
            `Where have your people fled to?`,
            [player => [Mood.quiz, `Where have your people fled to?`], asksTooMuch],
        ],
    ] as DialogueTree,
    `Right, I'm going then.`,
    [player => [Mood.neutral, `Right, I'm going then.`]] as DialogueTree,
];

const begone: DialogueTree[number] = timfraku => [Mood.angry, `I said: begone!`];

const youAgain: DialogueTree = [
    timfraku => [Mood.angry, `You again! Only a fool would ignore my instructions.`],
    options => [
        `Well there's a simple explanation for that...`,
        [player => [Mood.neutral, `Well there's a simple explanation for that...`], begone],
        `Not so much ignore as disregard...`,
        [player => [Mood.neutral, `Not so much ignore as disregard...`], begone],
        `What instructions??`,
        [player => [Mood.neutral, `What instructions??`], begone],
    ],
];

const trufitusSentMe = (): DialogueTree => [
    player => [Mood.neutral, `Trufitus sent me.`],
    timfraku => [Mood.quiz, `Trufitus Shakaya? What news does he send?`],
    player => [Mood.neutral, `Trufitus has communed with the gods. Your village was never cursed and your people are free to return.`],
    timfraku => [Mood.shock, `Bwana, do you speak the truth?`],
    player => [Mood.neutral, `Yes, I helped Trufitus gather ingredients for a commune potion.`],
    timfraku => [Mood.shock, `Then it must be true.`],
    boxShuts(concentrates),
];

const concentrates = async (player: Player): Promise<void> => {
    player.sendMessage('Timfraku appears to concentrate very deeply.');
    if (await waitsThere(player, CONCENTRATES)) {
        await saysMore(player, [
            timfraku => [Mood.happy, `I cannot thank you enough for what you have done so far.`],
            options => [
                `Your gratitude is all I deserve.`,
                [player => [Mood.happy, `Your gratitude is all I deserve.`], deservesMore, leadTo(oneLastThing)],
                `Well, some gold would be nice.`,
                [player => [Mood.shifty, `Well, some gold would be nice.`], deservesMore, leadTo(oneLastThing)],
                `So far??`,
                [player => [Mood.neutral, `So far??`], leadTo(oneLastThing)],
                `Ask about Village.`,
                [leadTo(village)],
            ],
        ]);
    }
};

const deservesMore: DialogueTree[number] = timfraku => [Mood.neutral, `No, Bwana, you deserve much more.`];

const oneLastThing = (): DialogueTree => [
    timfraku => [Mood.neutral, `I now ask you to do one last thing for our village.`],
    player => [Mood.neutral, `And what is that?`],
    leadTo(asksForHelp),
];

const asksForHelp = (player: Player): DialogueTree => [
    timfraku => [
        Mood.neutral,
        `I ask you to deliver the good news to my three sons Tamayu, Tinsay & Tiadeche, and then return them to the village.`,
    ],
    execute(() => reach(player, Stage.askedForHelp)),
    options =>
        titled('Start Tai Bwo Wannai Trio?', [
            `Yes`,
            [
                execute(() => reach(player, Stage.started)),
                player => [Mood.neutral, `Ok, I'll do it.`],
                timfraku => [Mood.neutral, `Thank you very much. I shall reward you greatly if you succeed.`],
                player => [Mood.neutral, `If I succeed? How hard can it be?`],
                timfraku => [Mood.neutral, `We shall see, Bwana.`],
            ],
            `No`,
            [
                player => [Mood.neutral, `No, I've had quite enough of the jungle already.`],
                timfraku => [Mood.neutral, `Very well. Return when you are ready.`],
            ],
        ]),
];

const readyToHelp: DialogueTree = [
    timfraku => [Mood.quiz, `Are you ready to help me?`],
    player => [Mood.neutral, `What do I have to do?`],
    leadTo(asksForHelp),
];

/** Once each of his sons has given what he owed. */
const isPaidByAll = (player: Player): boolean => {
    const { tamayu, tinsay, tiadeche } = stateOf(player);
    return tamayu === Tamayu.rewarded && tinsay === Tinsay.rewarded && tiadeche === Tiadeche.rewarded;
};

/** "Ask about Village.": his cleanup is younger than Lost City 289, which has the first and the last of these. */
const village = (player: Player): DialogueTree => [
    options => [
        `What do you do here?`,
        [leadTo(whatHeDoes)],
        `Is there anything interesting to do here?`,
        [
            player => [Mood.neutral, `Is there anything interesting to do here?`],
            timfraku => [
                Mood.neutral,
                `Yes Bwana, plenty of interesting things to do. Firstly you could make an effort to tidy the place up a little. Equip yourself with a machete and start cutting down the jungle that seems to be`,
            ],
            timfraku => [
                Mood.neutral,
                `Go and have a chat with Murcaily for information, he's tending the hardwood grove to the east of here.`,
            ],
            leadTo(village),
        ],
        `I've been doing some work around the village.`,
        [
            player => [Mood.neutral, `I've been doing some work around the village.`],
            timfraku => [
                Mood.neutral,
                `That's good Bwana, I would hate to think that you were just being lazy while you're in my kingdom!`,
            ],
            leadTo(village),
        ],
        ...(isPaidByAll(player)
            ? [`I'm just passing through.`, [player => [Mood.neutral, `I'm just passing through.`]] as DialogueTree]
            : [`Ok, thanks.`, [player => [Mood.neutral, `Ok, thanks.`]] as DialogueTree]),
    ],
];

const whatHeDoes = (): DialogueTree => [
    player => [Mood.neutral, `What do you do here?`],
    timfraku => [
        Mood.neutral,
        `It should be clear to anyone that I am the chief of Tai Bwo Wannai. I ensure that things run smoothly in this village.`,
    ],
];

const asksAboutSons = (): DialogueTree => [
    options => [
        `Can you tell me more about your sons?`,
        [
            player => [Mood.neutral, `Can you tell me more about your sons?`],
            timfraku => [Mood.neutral, `My first son is Tamayu. After him was born Tinsay. And after him was born Tiadeche.`],
            leadTo(oneSon),
        ],
        `Where can I find your sons?`,
        [
            player => [Mood.quiz, `Where can I find your sons?`],
            timfraku => [Mood.neutral, `On our island of Karamja. They will not have fled far.`],
            leadTo(asksAboutSons),
        ],
        `Is there anything I need?`,
        [
            player => [Mood.quiz, `Is there anything I need?`],
            timfraku => [Mood.neutral, `Patience, Bwana, patience.`],
            timfraku => [Mood.neutral, `And good conversation skills.`],
            leadTo(asksAboutSons),
        ],
        `I'll be back later.`,
        [player => [Mood.neutral, `I'll be back later.`]],
        `Ask about Village.`,
        [leadTo(village)],
    ],
];

const oneSon = (): DialogueTree => [
    options => [
        `Can you tell me more about Tamayu?`,
        [
            player => [Mood.quiz, `Can you tell me more about Tamayu?`],
            timfraku => [Mood.angry, `Tamayu was a natural born hunter. He killed his first monkey at the age of three!`],
            leadTo(oneSon),
        ],
        `Can you tell me more about Tinsay?`,
        [
            player => [Mood.quiz, `Can you tell me more about Tinsay?`],
            timfraku => [
                Mood.shifty,
                `Tinsay was brought up to be a priest. Be careful with him - he has acted strange since the accident.`,
            ],
            player => [Mood.quiz, `What accident?`],
            timfraku => [Mood.shifty, `It involved Jogres. We don't talk about it.`],
            leadTo(oneSon),
        ],
        `Can you tell me more about Tiadeche?`,
        [
            player => [Mood.quiz, `Can you tell me more about Tiadeche?`],
            timfraku => [Mood.sad, `Tiadeche always wanted to hunt fish. However, he has not had much success.`],
            player => [Mood.quiz, `How come?`],
            timfraku => [Mood.neutral, `He needs to improve his technique - but he does not heed my advice.`],
            leadTo(oneSon),
        ],
        `<col=0000ff>Return to previous menu</col>`,
        [leadTo(asksAboutSons)],
    ],
];

const sonsReturn = (player: Player): DialogueTree => [
    timfraku => [Mood.neutral, `My sons have returned to the village!`],
    timfraku => [Mood.neutral, `${NAMES[stateOf(player).title].asThanked}, please accept my eternal gratitude!`],
    options => [
        `Oh it was nothing really.`,
        [
            player => [Mood.neutral, `Oh it was nothing really.`],
            timfraku => [Mood.quiz, `It was? Very well. I still would that you accept my reward.`],
            player => [Mood.neutral, `Of course.`],
            leadTo(pays),
        ],
        `I'd rather have some gold please.`,
        [
            player => [Mood.neutral, `I'd rather have some gold please.`],
            timfraku => [Mood.neutral, `Of course. That is in your nature.`],
            leadTo(pays),
        ],
        `You know your sons have serious issues...`,
        [
            player => [Mood.neutral, `You know your sons have serious issues...`],
            timfraku => [
                Mood.neutral,
                `Of course. I sometimes wonder if they know they have issues. Anyway, please accept also my reward.`,
            ],
            leadTo(pays),
        ],
        `Eternal gratitude accepted.`,
        [
            player => [Mood.neutral, `Eternal gratitude accepted.`],
            timfraku => [
                Mood.neutral,
                `Very good. The spirits of my family will watch over you. And now, I would that you also accept a small token of my appreciation.`,
            ],
            leadTo(pays),
        ],
        `Ask about Village.`,
        [leadTo(village)],
    ],
];

const pays = (player: Player): DialogueTree => {
    if (stageOf(player) === Stage.sonsReturn) {
        player.setQuestProgress(QUEST_ID, Stage.paid);
        giveOrDrop(player, { itemId: gameId(COINS), amount: REWARD });
    }
    return [item => [COINS_ON_SHOW, `Timfraku hands you a big stack of gold coins.`], completes];
};

const completes: DialogueTree[number] = leadTo(player => [
    execute(() => {
        if (stageOf(player) === Stage.paid) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    }),
]);

const goAndSeeThem: DialogueTree = [
    timfraku => [Mood.neutral, `You should go and see my sons in the village. I think they have something for you.`],
    leadTo(village),
];

/** The scroll has been shut: he has one thing more to say, if he is still there to say it. */
export const sendsToSons = (player: Player): Promise<void> => saysMore(player, goAndSeeThem);

const talkOf = (player: Player): DialogueTree => {
    const { title } = stateOf(player);
    switch (stageOf(player)) {
        case Stage.notStarted:
            return whoDares;
        case Stage.spokeToTimfraku:
            return hasHelpedTrufitus(player) ? trufitusSentMe() : youAgain;
        case Stage.askedForHelp:
            return readyToHelp;
        case Stage.started:
            return [timfraku => [Mood.neutral, `Welcome back, ${title}.`], leadTo(asksAboutSons)];
        case Stage.sonsReturn:
            return sonsReturn(player);
        case Stage.paid:
            return [completes];
        default:
            return isPaidByAll(player)
                ? [timfraku => [Mood.neutral, `Ah, ${title}, welcome back to Tai Bwo Wannai.`], leadTo(village)]
                : goAndSeeThem;
    }
};

export const talkToTimfraku: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'timfraku', talkOf(player));
};
