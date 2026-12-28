import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { looksAtThing } from '@plugins/quests/shilo-village/trufitus';
import { Stage as TrioStage, stageOf as trioStageOf } from '@plugins/quests/tai-bwo-wannai-trio/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { HERBS, type HerbName, QUEST_ID, Stage, carries, foundAt, givenAt, isDone, setStage, stageOf, wantedHerb } from './stages';

/**
 * Trufitus Shakaya in his hut in Tai Bwo Wannai: trufitus.rs2; what he says of Shilo Village is that quest's.
 *
 * UNVERIFIED (CQ-107): what he makes of a herb that is not identified yet. Lost City's line for it asks for it to be cleaned, which is younger
 * than our game, where herbs are identified: it is left out (coordinator, 25 December 2026), and such a herb is here one he has no use for.
 */
const DRUIDIC_RITUAL = 'rs:druidic_ritual';

const beginning = (): DialogueTree => [
    trufitus => [Mood.happy, `Greetings Bwana!\nI am Trufitus Shakaya\nof the Tai Bwo Wannai village.`],
    trufitus => [Mood.happy, `Welcome to our humble village.`],
    options => [
        `What does Bwana mean?`,
        [leadTo(bwana)],
        `Tai Bwo Wannai? What does that mean?`,
        [leadTo(villagesName)],
        `It's a nice village, where is everyone?`,
        [leadTo(whereIsEveryone)],
    ],
];

const bwana = (): DialogueTree => [
    player => [Mood.happy, `What does Bwana mean?`],
    trufitus => [Mood.happy, `It means friend,\nand friends come in peace.\nI assume that you come in peace?`],
    options => [
        `Yes, of course I do.`,
        [
            player => [Mood.happy, `Yes, of course I do.`],
            trufitus => [Mood.happy, `Well, that is good news,\nas I may have a proposition for you.`],
            options => [
                `A proposition eh? Sounds interesting!`,
                [leadTo(proposition)],
                `I am sorry, but I am very busy.`,
                [leadTo(veryBusy)],
            ],
        ],
        `What does a warrior like me know about peace?`,
        [
            player => [Mood.happy, `What does a warrior like me know about peace?`],
            trufitus => [Mood.sad, `When you grow weary of violence\nand seek a more enlightened path,\nplease pay me a visit`],
            trufitus => [
                Mood.sad,
                `as I may have a proposition for you.\nNow I need to attend to the plight\nof my people. Please excuse me...`,
            ],
        ],
    ],
];

const proposition = (): DialogueTree => [
    player => [Mood.happy, `A proposition eh? Sounds interesting!`],
    trufitus => [Mood.neutral, `I hoped you would think so.\nMy people are afraid to stay in the village.`],
    trufitus => [Mood.neutral, `They have returned to the jungle\nand I need to commune with the gods`],
    trufitus => [Mood.neutral, `to see what fate befalls us.\nYou can help me by collecting\nsome herbs that I need.`],
    options => [
        `Me? How can I help?`,
        [leadTo(howCanIHelp)],
        `I am very sorry, but I don't have time for that.`,
        [player => [Mood.happy, `I am very sorry, but I don't have time for that.`], ...farewell],
    ],
];

const farewell: DialogueTree = [
    trufitus => [Mood.neutral, `Very well then,\nmay your journeys bring you much joy.`],
    trufitus => [Mood.neutral, `Maybe you will pass this way again and\nyou then take up my proposal?`],
    trufitus => [Mood.neutral, `But for now, fare thee well.`],
];

const veryBusy = (): DialogueTree => [player => [Mood.happy, `I am sorry, but I am very busy.`], ...farewell];

const villagesName = (): DialogueTree => [
    player => [Mood.happy, `Tai Bwo Wannai? What does that mean?`],
    trufitus => [Mood.happy, `It means 'small clearing in the jungle' but it is now the name of our village.`],
    options => [
        `It's a nice village, where is everyone?`,
        [leadTo(whereIsEveryone)],
        `I am sorry, but I am very busy.`,
        [leadTo(veryBusy)],
    ],
];

const whereIsEveryone = (): DialogueTree => [
    player => [Mood.happy, `It's a nice village, where is everyone?`],
    trufitus => [
        Mood.sad,
        `My people are afraid to stay in the village.\nThey have returned to the jungle.\nI need to commune with the gods\nto see what fate befalls us.`,
    ],
    trufitus => [Mood.sad, `You may be able to help with this.`],
    options => [`Me? How can I help?`, [leadTo(howCanIHelp)], `I am sorry, but I am very busy.`, [leadTo(veryBusy)]],
];

const howCanIHelp = (): DialogueTree => [
    player => [Mood.happy, `Me? How can I help?`],
    trufitus => [
        Mood.neutral,
        `I need to make a special brew!\nA potion that helps me to commune with the gods.\nFor this potion, I need very\nspecial herbs, that are only found in the deep jungle.`,
    ],
    trufitus => [
        Mood.neutral,
        `I can only guide you so far as the herbs are not easy to find. With some luck, you will find each herb in turn and bring to me. I will give you details of where to find the next herb.`,
    ],
    trufitus => [Mood.neutral, `In return for this great favour I will give you training in Herblore.`],
    options => [
        `Hmmm, sounds difficult, I don't know if I am ready for the challenge.`,
        [
            player => [Mood.happy, `Hmmm, sounds difficult, I don't know if I am ready for the challenge.`],
            trufitus => [
                Mood.neutral,
                `Very well then Bwana,\nmaybe you will return to me invigorated\nand ready to take up the challenge one day?`,
            ],
        ],
        `It sounds like just the challenge for me.`,
        [leadTo(challenge)],
    ],
];

const challenge = (player: Player): DialogueTree =>
    player.getQuest(DRUIDIC_RITUAL).complete
        ? [
              player => [Mood.happy, `It sounds like just the challenge for me.\nAnd it would make a nice break from killing things!`],
              execute(() => setStage(player, Stage.wantsSnakeWeed)),
              trufitus => [Mood.neutral, `That is excellent Bwana!\nThe first herb that you need to gather is called`],
              trufitus => [Mood.neutral, `Snake Weed.`],
              trufitus => [Mood.neutral, `It grows near the vines in an area to the south west where`],
              trufitus => [Mood.neutral, `the ground turns soft and the water kisses your feet.`],
          ]
        : // UNVERIFIED (CQ-107): the words are Lost City's own ("what happens originally?"). A film of a player without Druidic Ritual would settle it
          [text => 'You do not meet all of the requirements to start\nthe Jungle Potion quest.'];

const MOSS_LIKES: DialogueTree = [
    trufitus => [
        Mood.neutral,
        `It prefers rocks of high metal content and a frequently disturbed environment. There is some, I believe to the south east of this village.`,
    ],
];
const PENINSULA: DialogueTree = [
    trufitus => [
        Mood.neutral,
        `To the east you will find a small peninsula, it is just after the cliffs come down to meet the sands, here is where you should search for it.`,
    ],
];

const reallyNeeds = (name: HerbName): DialogueTree => [
    trufitus => [Mood.neutral, `I really need that ${HERBS[name].name} if I am to make this potion.`],
];

interface Words {
    asked: DialogueTree;
    /** "What's the clue again?" */
    clue: DialogueTree;
    /** To one who says they have it, and has not. */
    deceived: DialogueTree;
    /** Once he has it: what is next. */
    given: DialogueTree;
}

const deceived = (name: HerbName): DialogueTree => [trufitus => [Mood.neutral, `Please don't try to deceive me.`], ...reallyNeeds(name)];

const WORDS: Record<HerbName, Words> = {
    snakeWeed: {
        asked: [trufitus => [Mood.neutral, `Hello Bwana, do you have the Snake Weed?`]],
        clue: [
            trufitus => [
                Mood.neutral,
                `It grows near vines in an area to the south west\nwhere the ground turns soft and the water kisses your feet.`,
            ],
        ],
        deceived: deceived('snakeWeed'),
        given: [
            trufitus => [
                Mood.neutral,
                `Great, you have the Snake Weed!\nMany thanks. Ok, the next herb is called Ardrigal.\nIt is related to the palm and grows\nto the east in its brother's shady profusion.`,
            ],
            ...PENINSULA,
        ],
    },
    ardrigal: {
        asked: [trufitus => [Mood.neutral, `Hello Bwana, have you been able to get the Ardrigal?`]],
        clue: [
            trufitus => [
                Mood.neutral,
                `You are looking for Ardrigal.\nIt is related to the palm and grows\nin its brother's shady profusion.`,
            ],
            ...PENINSULA,
        ],
        deceived: deceived('ardrigal'),
        given: [
            trufitus => [Mood.neutral, `Great, you have the Ardrigal! Many thanks.`],
            trufitus => [
                Mood.neutral,
                `You are doing well Bwana. The next\nherb is called Sito Foil, and it grows best\nwhere the ground has been blackened\nby the living flame.`,
            ],
        ],
    },
    sitoFoil: {
        asked: [trufitus => [Mood.happy, `Greetings Bwana, have you been successful in getting the Sito Foil?`]],
        clue: [
            trufitus => [
                Mood.neutral,
                `You are looking for Sito Foil, and it grows best\nwhere the ground has been blackened\nby living flame.`,
            ],
        ],
        deceived: deceived('sitoFoil'),
        given: [
            trufitus => [Mood.neutral, `Well done Bwana, just two more herbs to collect.`],
            trufitus => [
                Mood.neutral,
                `The next herb is called Volencia Moss.\nIt clings to rocks for its existence.\nIt is difficult to see, so you must search for it well.`,
            ],
            ...MOSS_LIKES,
        ],
    },
    volenciaMoss: {
        asked: [trufitus => [Mood.happy, `Greetings Bwana, have you been successful in getting the Volencia Moss?`]],
        clue: [
            trufitus => [
                Mood.neutral,
                `You are looking for Volencia Moss.\nIt clings to rocks for its existence.\nIt is difficult to see, so you must search for it well.`,
            ],
            ...MOSS_LIKES,
        ],
        deceived: [
            trufitus => [Mood.neutral, `Please don't try to deceive me!\nI really need that Volencia Moss if I am to make this potion.`],
        ],
        given: [
            trufitus => [
                Mood.neutral,
                `Ah Volencia Moss, beautiful. One final herb and the potion will be complete. This is the most difficult to find as it inhabits the darkness of the underground. It is called Rogues Purse, and is only to be found in`,
            ],
            trufitus => [
                Mood.neutral,
                `caverns in the northern part of this island. A secret entrance to the caverns is set into the northern cliffs of this land. Take care Bwana as it may be dangerous.`,
            ],
        ],
    },
    roguesPurse: {
        asked: [trufitus => [Mood.happy, `Greetings Bwana, have you been successful in getting the Rogues Purse?`]],
        clue: [
            trufitus => [Mood.neutral, `You are looking for Rogues Purse.`],
            trufitus => [
                Mood.neutral,
                `It inhabits the darkness of the underground, and grows in caverns to the north. A secret entrance to the caverns is set into the northern cliffs, be careful Bwana.`,
            ],
        ],
        deceived: [
            trufitus => [Mood.neutral, `Please don't try to deceive me,\nI really need that Rogues Purse if I am to make this potion.`],
        ],
        given: [
            trufitus => [
                Mood.neutral,
                `Most excellent Bwana!\nYou have returned all the herbs to me\nand, I can finish the preparations\nfor the potion, and at last divine with the gods.`,
            ],
            trufitus => [Mood.neutral, `Many blessings on you!\nI must now prepare,\nplease excuse me while I make\nthe arrangements.`],
            leadTo(player => finishing(player)),
        ],
    },
};

/** One who has a herb of that kind and has not picked it for him: he sends them for a fresh one. */
const notFresh = (name: HerbName): DialogueTree => {
    // Small, as the item is called, but for the purse: Lost City has the line of it from a film
    const called = name === 'roguesPurse' ? HERBS[name].name : HERBS[name].name.toLowerCase();
    return [
        trufitus => [
            Mood.angry,
            `That's not fresh ${called}, did you pick it yourself? Go get me some fresh ${called} and remember to pick it yourself.`,
        ],
    ];
};

/** The herb he waits for, held out to him. */
const takes = (player: Player, name: HerbName): DialogueTree => {
    const herb = HERBS[name];
    if (stageOf(player) !== foundAt(herb)) {
        return notFresh(name);
    }
    if (player.removeFirstItem(herb.itemKey) === -1) {
        return WORDS[name].deceived;
    }
    setStage(player, givenAt(herb));
    return [item => [herb.itemKey, `You give the ${herb.name} to Trufitus.`], ...WORDS[name].given];
};

const waitsFor = (player: Player, name: HerbName): DialogueTree => [
    ...WORDS[name].asked,
    options => [
        `Of course!`,
        [
            player => [Mood.happy, `Of course!`],
            leadTo(player => (carries(player, HERBS[name].itemKey) ? takes(player, name) : WORDS[name].deceived)),
        ],
        `Not yet, sorry, what's the clue again?`,
        [
            // The space before the mark is Lost City's, at this herb alone
            player => [Mood.happy, `Not yet, sorry, what's the clue again${name === 'ardrigal' ? ' ' : ''}?`],
            ...WORDS[name].clue,
            ...reallyNeeds(name),
        ],
    ],
];

const finishing = (player: Player): DialogueTree => [
    text => 'Trufitus shows you some techniques in Herblore.\nYou gain some experience in Herblore.',
    execute(() => {
        if (stageOf(player) === Stage.givenAll) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    }),
];

/**
 * Said again and again until Timfraku has asked for help himself, which begins Tai Bwo Wannai Trio: Lost City 289, whose last line is recorded
 * word for word (OSRS, 1102 t14739).
 */
const afterwards: DialogueTree = [
    trufitus => [Mood.neutral, `My greatest respects Bwana,\nI have communed with my gods and the future`],
    trufitus => [Mood.neutral, `looks good for my people.\nWe are happy now that the gods are not angry with us.`],
    trufitus => [Mood.neutral, `With some blessings we will be safe here.`],
    trufitus => [
        Mood.neutral,
        `You should deliver the good news to Bwana Timfraku, Chief of Tai Bwo Wannai. He lives in a raised hut not far from here.`,
    ],
];

/** Once Timfraku has: OSRS, 1102 t14859. */
const noNews: DialogueTree = [
    player => [Mood.neutral, `Hello Bwana!`],
    trufitus => [
        Mood.neutral,
        `Greetings! I hope things are going well for you now. I have no new information since last we spoke. Needless to say, that if something does come up I will certainly get in touch directly.`,
    ],
];

const talkOf = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return trioStageOf(player) < TrioStage.askedForHelp ? afterwards : noNews;
    }
    const wanted = wantedHerb(player);
    if (wanted) {
        return waitsFor(player, wanted);
    }
    return stageOf(player) === Stage.givenAll ? finishing(player) : beginning();
};

export const talkToTrufitus: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'trufitus' }], talkOf(player));
};

const COINS = 'rs:coins';
const NO_USE_TICKS = 2;

/** After the quest he buys such herbs for a coin or four, and has no use for anything else. */
const collects: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const name = (Object.keys(HERBS) as HerbName[]).find(each => gameId(HERBS[each].itemKey) === item.itemId);
    const both = [player, { npc, key: 'trufitus' }];
    if (!name) {
        player.sendMessage('You hand over the item.');
        if (await waitsThere(player, NO_USE_TICKS)) {
            await dialogue(both, [trufitus => [Mood.neutral, `I'm sorry Bwana but I just don't have a use for that!`]]);
        }
        return;
    }
    if (
        !(await dialogue(both, [trufitus => [Mood.neutral, `Many thanks for the herb Bwana. I'll add it to my collection.`]])) ||
        player.removeFirstItem(HERBS[name].itemKey) === -1
    ) {
        return;
    }
    const amount = randomBetween(1, 4);
    giveOrDrop(player, { itemId: gameId(COINS), amount });
    player.sendMessage(`Trufitus gives you ${amount === 1 ? 'a coin' : `${amount} coins`} for the ${HERBS[name].name.toLowerCase()}.`);
};

const OF_THE_QUEST = Object.values(HERBS).flatMap(({ itemKey, unidentified }) => [itemKey, unidentified]);

export const useOnTrufitus: itemOnNpcActionHandler = async action => {
    const { player, npc, item } = action;
    if (isDone(player)) {
        if (!(await looksAtThing(action))) {
            await collects(action);
        }
        return;
    }
    const wanted = wantedHerb(player);
    if (!wanted || !OF_THE_QUEST.some(key => gameId(key) === item.itemId)) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    await dialogue(
        [player, { npc, key: 'trufitus' }],
        item.itemId === gameId(HERBS[wanted].itemKey)
            ? takes(player, wanted)
            : [
                  trufitus => [
                      Mood.neutral,
                      `Many thanks Bwana, but I don't need that herb at the moment. Can you please get me the herb I asked for?`,
                  ],
              ],
    );
};
