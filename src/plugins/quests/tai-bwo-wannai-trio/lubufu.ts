import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeItems } from '@plugins/travel/fare';
import { BAITED_VESSEL, Lubufu, RAW_KARAMBWANJI, Stage, VESSEL, isDone, stageOf, stateOf, update } from './stages';
import { boxShuts, saysMore, talk } from './talk';

/** Lubufu, the old fisherman by the shore south of Brimhaven, who alone knows how karambwan are caught: tbwt_lubufu.rs2 and OSRS 75, t3251 on. */
const BAIT_WANTED = 20;
const QUESTIONS_ANSWERED = 3;
const THINKS = { animation: 857, ticks: 2 };
const FISHING_XP = 1500;
// UNVERIFIED (CQ-109 e): Lost City 289 alone; a film of him spoken to twice before the quest would settle it
/** Whoever comes back within these ticks of being sent off is sent off again, and goes up to four tiles. */
const SENT_OFF_TICKS = 10;
const GOES_MOST = 4;

const sentOffUntil = new WeakMap<Player, number>();

const sendsOff: DialogueTree[number] = leadTo(player => [
    execute(() => {
        sentOffUntil.set(player, player.tickQueue.currentTick + SENT_OFF_TICKS);
        // Before the quest he forgets them again
        if (stageOf(player) === Stage.started) {
            meets(player, Lubufu.met);
        }
    }),
]);

const meets = (player: Player, step: number): void => {
    if (stateOf(player).lubufu < step) {
        update(player, { lubufu: step });
    }
};

const goAway: DialogueTree = [
    lubufu => [Mood.angry, `I said go away!`],
    player => [Mood.neutral, `Ok, I'm going...`],
    boxShuts(player => {
        const { walkingQueue, position } = player;
        const tiles = randomBetween(0, GOES_MOST);
        walkingQueue.clear();
        walkingQueue.valid = true;
        for (let gone = 1; gone <= tiles; gone++) {
            walkingQueue.add(position.x - gone, position.y);
        }
        sentOffUntil.set(player, player.tickQueue.currentTick + SENT_OFF_TICKS);
    }),
];

const whippersnapper: DialogueTree = [
    lubufu => [Mood.angry, `Watch where you're going, young whippersnapper!`],
    options => [
        `I wasn't going anywhere...`,
        [player => [Mood.neutral, `I wasn't going anywhere...`], lubufu => [Mood.angry, `Well then go away from here!`], sendsOff],
        `What's a whippersnapper?`,
        [
            player => [Mood.quiz, `What's a whippersnapper?`],
            lubufu => [Mood.angry, `It's a whip. Which snaps. Like me. Now leave!`],
            sendsOff,
        ],
        `Who are you?`,
        [
            player => [Mood.quiz, `Who are you?`],
            lubufu => [Mood.neutral, `I am Lubufu - the only fisherman who knows the secret of the Karambwan!`],
            player => [Mood.quiz, `What's a Karambwan?`],
            lubufu => [Mood.angry, `What a foolish question! Now leave!`],
            sendsOff,
        ],
    ],
];

/** Of karambwan one can only ask once he has said that he fishes for them; until then "Leave" has no dots (75 t3264 and t3276). */
const asks = (player: Player): DialogueTree => [
    options => [
        `Talk about him...`,
        [leadTo(aboutHim)],
        ...(stateOf(player).lubufu >= Lubufu.saidWhatHeDoes
            ? [`Talk about Karambwan...`, [leadTo(aboutKarambwan)], `Talk about something else...`, [leadTo(aboutElse)], `Leave...`, LEAVES]
            : [`Talk about something else...`, [leadTo(aboutElse)], `Leave`, LEAVES]),
    ],
];

const LEAVES: DialogueTree = [player => [Mood.neutral, `I'll be back later.`], lubufu => [Mood.angry, `Don't hurry back!`]];

const relative = (question: string, answer: string): [string, DialogueTree] => [
    question,
    [player => [Mood.quiz, question], lubufu => [Mood.neutral, answer], leadTo(asks)],
];

const aboutHim = (player: Player): DialogueTree => {
    meets(player, Lubufu.talkedTo);
    return [
        options => [
            `Who are you?`,
            [
                player => [Mood.quiz, `Who are you?`],
                lubufu => [Mood.neutral, `I am Lubufu, son of Kedoaba, brother of Kedenda and second cousin twice removed of Ibeli!`],
                options => [
                    ...relative(`Who is Kedoaba?`, `Kedoaba is my father, the father of Kedenda and second uncle twice removed of Ibeli!`),
                    ...relative(`Who is Kedenda?`, `Kedenda is the son of my father, my brother and second cousin twice removed of Ibeli!`),
                    ...relative(
                        `Who is Ibeli?`,
                        `Ibeli is the second nephew twice removed of my father, and the second cousin twice removed of myself and my brother!`,
                    ),
                    `Do you have any children?`,
                    [
                        player => [Mood.quiz, `Do you have any children?`],
                        lubufu => [Mood.sad, `Alas, no. Focussed and determined in my trade as I was, I never found a suitable wife.`],
                        lubufu => [Mood.sad, `It is a great shame that the secret of the Karambwan has to die with me.`],
                        player => [Mood.neutral, `You could tell me the secret...`],
                        lubufu => [Mood.angry, `Hah! What a stupid thought! The secret is mine and mine alone!`],
                        leadTo(asks),
                    ],
                ],
            ],
            `Where are you from?`,
            [
                player => [Mood.quiz, `Where are you from?`],
                lubufu => [
                    Mood.neutral,
                    `Our island of Karamja. Long ago, before you were even a thought in the back of a mind, I used to play on these beaches with the pebbles and stones.`,
                ],
                player => [Mood.quiz, `So you didn't have many friends then?`],
                lubufu => [Mood.angry, `Silence!`],
                lubufu => [
                    Mood.neutral,
                    `As I grew older the ways of the world became apparent to me, and my attention turned from the rocks of the land to the fish in the sea.`,
                ],
                player => [Mood.quiz, `And ... ?`],
                lubufu => [
                    Mood.neutral,
                    `Despite what you might hear, there are plenty of fish in the sea! Especially when they can only be caught by me!`,
                ],
                leadTo(asks),
            ],
            `What do you do?`,
            [leadTo(whatHeDoes)],
            `How old are you?`,
            [leadTo(howOld)],
        ],
    ];
};

const whatHeDoes = (player: Player): DialogueTree => {
    const mayHelp = stateOf(player).lubufu >= Lubufu.saidWhatHeDoes;
    return [
        player => [Mood.quiz, `What do you do?`],
        lubufu => [
            Mood.neutral,
            `Nowadays I mostly fish for Karambwan and collect their bait. Collecting the bait has become increasingly tiresome, what with my age and health.`,
        ],
        execute(() => meets(player, Lubufu.saidWhatHeDoes)),
        options => [
            `What do you do with your Karambwan?`,
            [leadTo(whatWithThem)],
            `How old are you?`,
            [leadTo(howOld)],
            `What do you use for bait?`,
            [leadTo(whatBait)],
            ...(mayHelp ? [`I could help collect the bait.`, [leadTo(couldHelp)]] : []),
        ],
    ];
};

const howOld = (): DialogueTree => [
    player => [Mood.quiz, `How old are you?`],
    lubufu => [
        Mood.neutral,
        `An order of magnitude older than you! What an impudent question! Collecting bait has become hard enough at this age as it is without having to endure the chiding of you young people!`,
    ],
    options => [
        `Which other young people come by here?`,
        [lubufu => [Mood.neutral, `Hmm ... nobody I can recall right now.`], leadTo(asks)],
        `What do you use for bait?`,
        [leadTo(whatBait)],
        `I could help collect the bait.`,
        [leadTo(couldHelp)],
    ],
];

const whatBait = (): DialogueTree => [
    player => [Mood.quiz, `What do you use for bait?`],
    lubufu => [Mood.angry, `That is part of the secret! Why would I tell you?`],
    leadTo(asks),
];

const aboutKarambwan = (): DialogueTree => [
    options => [
        `What is a Karambwan?`,
        [leadTo(whatTheyAre)],
        `What do you do with your Karambwan?`,
        [leadTo(whatWithThem)],
        `What do you use for bait?`,
        [leadTo(whatBait)],
        `What does Karambwan taste like?`,
        [leadTo(howTheyTaste)],
    ],
];

const aboutElse = (player: Player): DialogueTree => {
    meets(player, Lubufu.talkedTo);
    return [
        options => [
            `I have come for your soul.`,
            [
                player => [Mood.angry, `I have come for your soul.`],
                lubufu => [Mood.neutral, `Well you've wasted your time. My soul is long gone, along with my compassion.`],
                leadTo(asks),
            ],
            `I'm with the Fishing Guild Anti-Monopoly Department.`,
            [
                player => [Mood.neutral, `I'm from the Fishing Guild Anti-Monopoly Department.`],
                lubufu => [Mood.neutral, `And I'm from the Island Karamja. What do you want?`],
                player => [Mood.neutral, `We demand that you hand over the secret of the Karambwan.`],
                lubufu => [Mood.neutral, `Erm ... no.`],
                player => [Mood.neutral, `Oh, ok then. It was worth a try.`],
                leadTo(asks),
            ],
            `Do you have any spare monkey skin lying around?`,
            [
                player => [Mood.quiz, `Do you have any spare monkey skin lying around?`],
                lubufu => [Mood.neutral, `Funny you should say that...`],
                player => [Mood.quiz, `Why's that? Do you have any?`],
                lubufu => [Mood.neutral, `Well, people have been asking me for monkey skins all day!`],
                lubufu => [Mood.neutral, `But no, I'm out of monkey skin.`],
                leadTo(asks),
            ],
            `I've heard something about an accident.`,
            [
                player => [Mood.neutral, `I've heard something about an accident.`],
                lubufu => [Mood.neutral, `You will want to ask one of the tribesmen. I don't usually talk about it.`],
                leadTo(asks),
            ],
        ],
    ];
};

/** An answer about karambwan ends in his other questions, or, once he has his bait, counts towards his trust. */
const answered = (player: Player, more?: DialogueTree[number]): DialogueTree => {
    const { lubufu, questions } = stateOf(player);
    if (lubufu < Lubufu.hasBait) {
        return [leadTo(asks)];
    }
    const now = questions + 1;
    update(player, now < QUESTIONS_ANSWERED ? { questions: now } : { questions: now, lubufu: Lubufu.offers });
    return [
        ...(more ? [more] : []),
        ...(now < QUESTIONS_ANSWERED ? [] : [lubufu => [Mood.neutral, `My, you're keen aren't you?`], boxShuts(thinks)]),
    ] as DialogueTree;
};

const whatTheyAre = (): DialogueTree => [
    player => [Mood.quiz, `What is a Karambwan?`],
    lubufu => [Mood.neutral, `A species of octopus native to the island which I and I alone know how to catch.`],
    leadTo(player => answered(player, lubufu => [Mood.shifty, `You should really ought to know that by now.`])),
];

const whatWithThem = (player: Player): DialogueTree => [
    player => [Mood.quiz, `What do you do with your Karambwan?`],
    lubufu => [Mood.neutral, `I eat what I need and sell the rest to the Shrimp and Parrot restaurant.`],
    ...(stateOf(player).lubufu < Lubufu.hasBait
        ? ([
              player => [Mood.quiz, `Where is the Shrimp and Parrot?`],
              lubufu => [Mood.angry, `You don't know anything do you? Just north of here, in Brimhaven!`],
          ] as DialogueTree)
        : []),
    leadTo(player =>
        answered(player, lubufu => [Mood.neutral, `Before you ask, the Shrimp and Parrot is just north of here, in Brimhaven.`]),
    ),
];

const howTheyTaste = (): DialogueTree => [
    player => [Mood.quiz, `What does Karambwan taste like?`],
    lubufu => [Mood.neutral, `That depends entirely on how it is cooked...`],
    player => [Mood.quiz, `What do you mean?`],
    lubufu => [
        Mood.neutral,
        `Novicely cooked Karambwan is often poisonous to large mammals such as humans. If you buy some and cook it, be careful.`,
    ],
    leadTo(player => answered(player)),
];

const howTheyAreCaught = (): DialogueTree => [
    player => [Mood.quiz, `What do you use to catch Karambwan?`],
    lubufu => [
        Mood.neutral,
        `Well ... since you ask, a specially constructed octopus pot. But don't tell anybody - that's part of the secret!`,
    ],
    leadTo(player => answered(player)),
];

const couldHelp = (): DialogueTree => [
    player => [Mood.neutral, `I could help collect the bait.`],
    lubufu => [Mood.angry, `And why would you help me?`],
    options => [
        `You sound like you could do with the help.`,
        [
            player => [Mood.neutral, `You sound like you could do with the help.`],
            lubufu => [Mood.neutral, `Well perhaps you're right. It's nigh time I could do with some help after all.`],
            leadTo(tellsOfBait),
        ],
        `You sound like you need help.`,
        [
            player => [Mood.neutral, `You sound like you need help.`],
            lubufu => [Mood.angry, `How dare you say such a thing! Be off with you!`],
        ],
        `I enjoy collecting meaningless items for people.`,
        [
            player => [Mood.neutral, `I enjoy collecting meaningless items for people.`],
            lubufu => [Mood.angry, `Meaningless? You know nothing of the Karambwan! Now leave!`],
        ],
        `You're right. I don't want to help.`,
        [
            player => [Mood.neutral, `You're right. I don't want to help.`],
            lubufu => [Mood.neutral, `I didn't for one moment think you did.`],
            leadTo(asks),
        ],
    ],
];

const tellsOfBait = (player: Player): DialogueTree => {
    meets(player, Lubufu.offeredHelp);
    return [
        lubufu => [
            Mood.neutral,
            `I have a fair amount of bait left over since last time I collected some, but I will be needing more shortly.`,
        ],
        player => [Mood.neutral, `Ok. Where can I find the bait? I don't even know what it is!`],
        lubufu => [
            Mood.neutral,
            `Patience. I have kept the nature of the Karambwan a closely guarded secret. There is nobody alive who knows more about them than I do. Furthermore, there is nobody alive who even knows how they feed.`,
        ],
        lubufu => [
            Mood.neutral,
            `You must therefore understand that what I am about to tell you is given in complete trust, and that you are to tell nobody else.`,
        ],
        player => [Mood.neutral, `I understand.`],
        lubufu => [
            Mood.neutral,
            `Very well. The Karambwan are a form of octopus native to our island of Karamja. They feed solely on Karambwanji, a brightly coloured fish which also inhabits the coastal waters surrounding the island.`,
        ],
        lubufu => [
            Mood.neutral,
            `Karambwanji congregate in coastal shoals near the Holy Lake. You will find it easiest to fish for them there.`,
        ],
        player => [Mood.quiz, `Where is the Holy Lake?`],
        lubufu => [Mood.neutral, `Just to the south of Tai Bwo Wannai Village. I'm sure you've met the locals already.`],
        player => [Mood.quiz, `And what do I use to fish for the bait?`],
        execute(() => meets(player, Lubufu.wantsBait)),
        lubufu => [Mood.neutral, `Any small net will do. Return here as soon as you have caught 20 Karambwanji.`],
    ];
};

const hasTheyBait = (player: Player): DialogueTree => {
    const { bait } = stateOf(player);
    if (!player.inventory.has(RAW_KARAMBWANJI)) {
        return [
            lubufu => [Mood.quiz, `Have you retrieved the Karambwanji yet?`],
            player => [Mood.neutral, `No, I'm still fishing for them.`],
            lubufu => [Mood.neutral, `Well hurry! My reserves are beginning to run low.`],
        ];
    }
    return [
        lubufu => [Mood.quiz, `Have you retrieved the Karambwanji yet?`],
        ...((bait > 0 ? [lubufu => [Mood.neutral, `I still need ${BAIT_WANTED - bait} more.`]] : []) as DialogueTree),
        player => [Mood.neutral, `Yes, I have some here.`],
        leadTo(takesBait),
    ];
};

const takesBait = (player: Player): DialogueTree => {
    const { bait } = stateOf(player);
    const given = takeItems(player, gameId(RAW_KARAMBWANJI), BAIT_WANTED - bait);
    if (given === 0) {
        return [];
    }
    const now = bait + given;
    update(player, now < BAIT_WANTED ? { bait: now } : { bait: now, lubufu: Lubufu.hasBait });
    return [
        item => [RAW_KARAMBWANJI, `You hand Lubufu ${given} raw Karambwanji.`],
        now < BAIT_WANTED
            ? lubufu => [Mood.neutral, `Hurry along now. I still need ${BAIT_WANTED - now} more.`]
            : lubufu => [Mood.happy, `Thank you! This should tide me over for the next month.`],
    ];
};

const asksOnceMore: DialogueTree = [
    options => [
        `What is a Karambwan?`,
        [leadTo(whatTheyAre)],
        `What do you do with your Karambwan?`,
        [leadTo(whatWithThem)],
        `What do you use to catch Karambwan?`,
        [leadTo(howTheyAreCaught)],
        `What does Karambwan taste like?`,
        [leadTo(howTheyTaste)],
    ],
];

const thinks = async (player: Player, npc: Npc): Promise<void> => {
    player.sendMessage('Lubufu appears to think for a moment.');
    npc.playAnimation(THINKS.animation);
    if (await waitsThere(player, THINKS.ticks)) {
        await saysMore(player, [
            lubufu => [Mood.quiz, `How would you feel about becoming my apprentice?`],
            player => [Mood.quiz, `That's a slight change in attitude...`],
            lubufu => [Mood.neutral, `As much as I need to protect the secret, I should not carry it to the grave.`],
            lubufu => [Mood.neutral, `You seem a trustworthy type of person. Do you want to train as my apprentice?`],
            yesOrNo,
        ]);
    }
};

const yesOrNo: DialogueTree[number] = options => [
    `Yes!`,
    [
        leadTo(player => {
            meets(player, Lubufu.accepted);
            return [
                player => [Mood.neutral, `Yes!`],
                lubufu => [Mood.neutral, `I'm glad to hear it. I'm sure the secrets of the Karambwan will be safe with you.`],
                leadTo(teaches),
            ];
        }),
    ],
    `No.`,
    [
        player => [Mood.neutral, `No.`],
        lubufu => [Mood.neutral, `Well the offer remains open. You're the most trustworthy person I have met in a long time.`],
        lubufu => [Mood.neutral, `Let me know if you change your mind.`],
    ],
];

const teaches = (player: Player): DialogueTree => [
    item => [RAW_KARAMBWANJI, `Lubufu teaches you a new fishing technique.`],
    lubufu => [
        Mood.neutral,
        `In our language, Karambwan literally means 'Friend of Karamja.' As a friend of mine I will now show you how to fish for them.`,
    ],
    lubufu => [
        Mood.neutral,
        `There are two aspects to fishing for Karambwan. Firstly, you must have the correct bait. Secondly, you must have the correct equipment.`,
    ],
    lubufu => [
        Mood.neutral,
        `You already know of the Karambwanji, which shoal in the Holy Lake to the south. As I have explained, the Karambwan feed only on the Karambwanji, which are therefore the perfect bait.`,
    ],
    player => [Mood.quiz, `But what kind of equipment do you use?`],
    lubufu => [
        Mood.neutral,
        `It is futile to attempt to catch Karambwan with something as basic as a net. They are too strong and vicious to be caught in such a fashion.`,
    ],
    lubufu => [
        Mood.neutral,
        `I have spent many years designing a specially shaped vessel, into which Karambwan may pass but from which they may not return.`,
    ],
    lubufu => [
        Mood.neutral,
        `If this vessel is loaded with Karambwanji, and then repeatedly lowered into a Karambwan shoal, then you should shortly find a Karambwan octopus trapped inside.`,
    ],
    lubufu => [
        Mood.neutral,
        `I will now give you a Karambwan fishing vessel with which you can practise. Make sure you do not lose it. Under no circumstance may you give or show this to anybody. Do you understand?`,
    ],
    player => [Mood.neutral, `Yes, I understand.`],
    execute(() => {
        if (stateOf(player).lubufu < Lubufu.done) {
            update(player, { lubufu: Lubufu.done });
            giveOrDrop(player, { itemId: gameId(VESSEL), amount: 1 });
            player.skills.addExp('fishing', FISHING_XP);
        }
    }),
    item => [VESSEL, `Lubufu hands you a Karambwan vessel.`],
    lubufu => [Mood.neutral, `Feel free to practise on my fishing spot.`],
];

const hasAVessel = (player: Player): boolean => player.inventory.has(VESSEL) || player.inventory.has(BAITED_VESSEL);

/** What is said to have become of the vessel, and what he makes of it. */
const LOST: [string, string][] = [
    [`... a shark ate it!`, `Well you'd better hope for your sake that this shark is never caught!`],
    [`... a Karambwan stole it!`, `Well you'd better hope for your sake that this Karambwan is never caught!`],
    [`... it floated away!`, `Well you'd better hope for your sake that it never floats back!`],
];

const lostTheVessel: DialogueTree = [
    player => [Mood.shifty, `Actually, I've lost my Karambwan vessel.`],
    lubufu => [Mood.angry, `You did what!? I hope nobody else has seen it...`],
    player => [Mood.neutral, `Don't worry - nobody will find it...`],
    options =>
        LOST.flatMap(([excuse, answer]) => [
            excuse,
            [player => [Mood.neutral, excuse], lubufu => [Mood.angry, answer], leadTo(givesAnother)] as DialogueTree,
        ]),
];

const givesAnother = (player: Player): DialogueTree => [
    lubufu => [Mood.neutral, `In the meantime, you can practise with this.`],
    execute(() => giveOrDrop(player, { itemId: gameId(VESSEL), amount: 1 })),
    item => [VESSEL, `Lubufu hands you a Karambwan vessel.`],
    player => [Mood.neutral, `Thank you so much.`],
    lubufu => [Mood.angry, `Don't mention it. I mean that.`],
];

const howFares = (player: Player): DialogueTree => [
    lubufu => [Mood.quiz, `How fares my apprentice?`],
    options => [
        `I'm fine thanks.`,
        [player => [Mood.neutral, `I'm fine thanks.`], lubufu => [Mood.happy, `And I'm glad to hear it!`]],
        `I've been catching a whole load of Karambwan!`,
        [
            player => [Mood.neutral, `I've been catching a whole load of Karambwan!`],
            lubufu => [Mood.happy, `Look at you - outgrowing your boots already!`],
        ],
        ...(hasAVessel(player) ? [] : [`Actually, I've lost my Karambwan vessel.`, lostTheVessel]),
        `Awful!`,
        [
            player => [Mood.neutral, `Awful!`],
            lubufu => [Mood.quiz, `Why?`],
            player => [Mood.neutral, `Everybody keeps asking me to run around and do their errands!`],
            lubufu => [Mood.neutral, `Living the hard life of a fisherman now, eh.`],
        ],
    ],
];

const talkOf = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [
            lubufu => [
                Mood.angry,
                `You deceived me you confoundering dolt! Because of you, my entire business is ruined! Get out of my sight!`,
            ],
        ];
    }
    const { lubufu } = stateOf(player);
    switch (lubufu) {
        case Lubufu.unknown:
            return (sentOffUntil.get(player) ?? -1) > player.tickQueue.currentTick ? goAway : whippersnapper;
        case Lubufu.met:
            return [
                lubufu => [Mood.angry, `You again! I thought I told you to go away!`],
                player => [Mood.neutral, `You did. I came back.`],
                lubufu => [Mood.angry, `So I see. What would a fool like you want with me?`],
                leadTo(asks),
            ];
        case Lubufu.offeredHelp:
            return tellsOfBait(player);
        case Lubufu.wantsBait:
            return hasTheyBait(player);
        case Lubufu.hasBait:
            return asksOnceMore;
        case Lubufu.offers:
            return [
                lubufu => [Mood.neutral, `Ah ... you again. Have you changed your mind yet? Do you want to train as my apprentice?`],
                yesOrNo,
            ];
        case Lubufu.accepted:
            return teaches(player);
        case Lubufu.done:
            return howFares(player);
        default:
            return asks(player);
    }
};

export const talkToLubufu: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'lubufu', talkOf(player));
};

export const useOnLubufu: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    if (stateOf(player).lubufu !== Lubufu.wantsBait || item.itemId !== gameId(RAW_KARAMBWANJI)) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    await talk(player, npc, 'lubufu', takesBait(player));
};
