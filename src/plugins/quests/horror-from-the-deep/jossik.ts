import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { isInCave, motherComes, youngOneComes } from './dagannoths';
import { GODS, type God, bookOf, claim, hasBook, hasClaimed, isWhole } from './prayer-books';
import { Stage, isComplete, ownsAnywhere, stageOf } from './stages';

/**
 * Jossik, hurt in the cave below his lighthouse, and home again in it with a shop and an eye for old prayer books: horror_lighthousekeeper.rs2. The
 * talk of the casket is recorded, by one who had lost it and read Zamorak on it (OSRS 90 t4611 to t4628).
 */
export const JOSSIK = { hurt: 'rs:jossik:1335', home: 'rs:jossik' } as const;
const SHOP = 'rs:shop/lighthouseshop';
export const CASKET = 'rs:rusty_casket';
const BOOK_PRICE = 5000;

const NOW_THAT_IT_IS_DEAD: DialogueTree = [player => [Mood.happy, `Okay, now that the creature's dead we can get you out of here.`]];
const NO_YOU_DO_NOT_UNDERSTAND: DialogueTree = [
    jossik => [Mood.scared, `No... you do not understand...`],
    jossik => [Mood.scared, `That was not the creature that attacked me...`],
    jossik => [Mood.scared, `That was one of its babies...`],
];

/** What is said over the young one, and what comes of it, however much of it is heard out once the player has spoken. */
export const ofTheYoungOne = async (player: Player, jossik: Npc | undefined): Promise<void> => {
    if (!(await dialogue([player], NOW_THAT_IT_IS_DEAD))) {
        return;
    }
    if (jossik) {
        await dialogue([player, { npc: jossik, key: 'jossik' }], NO_YOU_DO_NOT_UNDERSTAND);
    }
    if (isInCave(player.position)) {
        await motherComes(player);
    }
};

export const talkToHurtJossik: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) === Stage.beatenYoung) {
        await ofTheYoungOne(player, npc);
    } else if (stageOf(player) === Stage.repaired) {
        let isSentFor = false;
        await dialogue(
            [player, { npc, key: 'jossik' }],
            [
                jossik => [
                    Mood.scared,
                    `*cough* Please... please help me... I think my leg is broken, and those creatures will be back any minute now!`,
                ],
                player => [Mood.confused, `I guess you're Jossik then... What creatures are you talking about?`],
                jossik => [Mood.scared, `I... I do not know. I have never seen their like before!`],
                jossik => [
                    Mood.scared,
                    `I was searching for information about my uncle Silas, who vanished mysteriously from this lighthouse many months ago. I found the secret of that strange wall, and discovered that I could use it as a door, but when I`,
                ],
                jossik => [Mood.scared, `came down here I was attacked by...`],
                jossik => [
                    Mood.scared,
                    `Well, I do not know what they are, but they are very strong! They hurt me badly enough to trap me here, and I have been fearing for my life ever since!`,
                ],
                player => [Mood.neutral, `Don't worry, I'm here now. Larrissa was worried about you and asked for my help.`],
                player => [
                    Mood.neutral,
                    `I'll go back upstairs and let her know that I've found you and that you're still alive, and then we can work out some way of getting you out of here, okay?`,
                ],
                execute(() => (isSentFor = true)),
                jossik => [Mood.scared, `NO! No, you can't leave me now! Look! They're coming again! Do something!`],
            ],
        );
        if (isSentFor && isInCave(player.position)) {
            await youngOneComes(player);
        }
    }
};

const asksWhatItSays = (player: Player, before?: God): DialogueTree => [
    options =>
        titled(
            'What does the casket say?',
            GODS.flatMap(god => [god, [leadTo(() => (god === before ? isSureOf(player, god) : guesses(player, god)))]]),
        ),
];
const guesses = (player: Player, god: God): DialogueTree => [
    player => [Mood.confused, `I think it says... ${god}...`],
    jossik => [Mood.quiz, `Are you sure? I mean, are you REALLY sure? Maybe you'd better look again...`],
    leadTo(() => asksWhatItSays(player, god)),
];
const isSureOf = (player: Player, god: God): DialogueTree => [
    player => [Mood.neutral, `Nope, it definitely says ${god}.`],
    jossik => [Mood.neutral, `I think you're right! Hand it here, and let's see what's inside!`],
    execute(() => {
        if (!hasClaimed(player, god)) {
            player.removeFirstItem(CASKET);
            claim(player, god);
        }
    }),
    jossik => [
        Mood.happy,
        `Wow! It's ${bookOf(god).called}! I thought these things had all vanished! Well, it's all yours, I hope you appreciate it.`,
    ],
];

const ofTheCasket = (player: Player): DialogueTree => {
    if (player.inventory.has(CASKET)) {
        return [
            player => [Mood.neutral, `I have it here. You said you might be able to tell me something about it...`],
            jossik => [Mood.neutral, `I can indeed! Here, let me have a closer look...`],
            jossik => [Mood.neutral, `Yes! There is something written on it!`],
            jossik => [Mood.neutral, `It is very faint however... Can you read it?`],
            leadTo(() => asksWhatItSays(player)),
        ];
    }
    if (ownsAnywhere(player, CASKET)) {
        return [
            player => [Mood.happy, `I have it stored safely.`],
            jossik => [Mood.happy, `Well, bring it here and let's take a look at it!`],
        ];
    }
    if (!player.inventory.hasSpace()) {
        return [
            player => [Mood.confused, `I never had any casket from that monster...?`],
            jossik => [
                Mood.happy,
                `Why, of course you did! You dropped it and I picked it up! Now, free up some inventory space so we can see what's inside it.`,
            ],
        ];
    }
    return [
        player => [Mood.confused, `I never had any casket from that monster...?`],
        jossik => [Mood.happy, `Why, of course you did! You dropped it and I picked it up! I have it right here!`],
        jossik => [Mood.happy, `Now let's have a look at it... There is some writing on it, but it is very faint... Can you make it out?`],
        leadTo(() => asksWhatItSays(player)),
    ];
};

const returns = (player: Player, lost: God[]): DialogueTree => {
    const [god] = lost;
    if (player.inventory.getOpenSlotCount() < lost.length) {
        return lost.length > 1
            ? [
                  jossik => [
                      Mood.happy,
                      `As a matter of fact I did! I found these books, and I recognized them as yours! Come back and see me when you have some inventory space to take them off of me. I'll look after them for you until then.`,
                  ],
              ]
            : [
                  jossik => [
                      Mood.happy,
                      `As a matter of fact I did! I found a book of ${god}, and I recognized it as yours! Come back and see me when you have some inventory space to take it off of me. I'll look after it for you until then.`,
                  ],
              ];
    }
    return [
        execute(() => {
            for (const each of lost) {
                player.giveItem(isWhole(player, each) ? bookOf(each).whole : bookOf(each).damaged);
            }
        }),
        ...(lost.length > 1
            ? [
                  jossik => [
                      Mood.happy,
                      `As a matter of fact I did! These books washed up on the beach not so long ago, I recognized them as yours immediately! Here you go!`,
                  ],
              ]
            : [
                  jossik => [
                      Mood.happy,
                      `As a matter of fact I did! This book of ${god} washed up on the beach not so long ago, I recognized it as yours immediately! Here you go!`,
                  ],
              ]),
    ];
};

const buys = (player: Player, god: God): DialogueTree => {
    if (coinsHeld(player) < BOOK_PRICE) {
        return [jossik => [Mood.angry, `Hey! No cash, no sale!`]];
    }
    if (!player.inventory.hasSpace()) {
        return [jossik => [Mood.neutral, `You're gonna need to free up some space there, I think.`]];
    }
    return [
        execute(() => {
            payCoins(player, BOOK_PRICE);
            claim(player, god);
        }),
        jossik => [Mood.happy, `Here you go!`],
    ];
};

/** Another once those they have are whole, and any they lost for nothing. */
const ofMoreBooks = (player: Player): DialogueTree => {
    const claimed = GODS.filter(god => hasClaimed(player, god));
    const lost = claimed.filter(god => !hasBook(player, god));
    if (lost.length > 0) {
        return returns(player, lost);
    }
    if (claimed.some(god => !isWhole(player, god))) {
        return [jossik => [Mood.happy, `Well....`], jossik => [Mood.happy, `No... Sorry adventurer, I haven't.`]];
    }
    const left = GODS.filter(god => !claimed.includes(god));
    if (left.length === 0) {
        return [
            jossik => [
                Mood.happy,
                `Nope, sorry adventurer, I guess you've found them all! I'll let you know if any new ones show up though!`,
            ],
        ];
    }
    return [
        ...(left.length === 1
            ? [
                  jossik => [
                      Mood.happy,
                      `Funnily enough I have! I found this book in a casket just the other day! I'll sell it to you for 5000 coins; What do you say?`,
                  ],
              ]
            : [
                  jossik => [
                      Mood.happy,
                      `Funnily enough I have! I found these two books in caskets just the other day! I'll sell one to you for 5000 coins; What do you say?`,
                  ],
              ]),
        options => [
            ...left.flatMap(god => [`Buy a book of ${god}`, [leadTo(() => buys(player, god))]]),
            `Don't buy anything`,
            [player => [Mood.neutral, `No thanks.`], jossik => [Mood.happy, `Okay! Suit yourself.`]],
        ],
    ];
};

export const talkToJossik: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!isComplete(player)) {
        return;
    }
    let shops = false;
    const again: DialogueTree = [
        jossik => [Mood.happy, `Hello again, adventurer. What brings you this way?`],
        options => [
            `Can I see your wares?`,
            [
                player => [Mood.quiz, `Can I see your wares?`],
                jossik => [Mood.happy, `Sure thing I think you'll find my prices are remarkable!`],
                execute(() => (shops = true)),
            ],
            `Have you found any new prayerbooks?`,
            [player => [Mood.quiz, `Have you found any new prayerbooks?`], leadTo(ofMoreBooks)],
        ],
    ];
    const isKnown = GODS.some(god => hasClaimed(player, god));
    await dialogue(
        [player, { npc, key: 'jossik' }],
        isKnown
            ? again
            : [
                  player => [Mood.happy, `I see you managed to escape from those monsters intact!`],
                  jossik => [
                      Mood.happy,
                      `It seems I was not as injured as I thought I was after all! I must thank you again for all of your help! Now, about that casket you found on that monster's corpse...`,
                  ],
                  leadTo(ofTheCasket),
              ],
    );
    if (shops) {
        findShop(SHOP)?.open(player);
    }
};
