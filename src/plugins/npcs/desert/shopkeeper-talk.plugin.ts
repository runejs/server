import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, goto } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { askRokuh } from '@plugins/quests/spirits-of-the-elid/neighbours';
import { Stage, stageOf } from '@plugins/quests/the-tourist-trap/stages';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What the desert's shopkeepers say to sell their wares: the OSRS wiki's transcripts, standard dialogue. Trade is the
 * shops plugin's; Ali the Barman and the Linen Worker of Sophanem (Raetul, by his examine, until Contact! named him in
 * January 2007) open their shops by talk alone. What belongs to The Feud is left out, which is not built.
 *
 * UNVERIFIED (MF-61): the moods are ours, but for the Bedabin Nomad's; the transcripts give none. Recordings of them would settle them.
 */

// Transcript:Kazemde (rev 14295745)
const kazemde = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Can I help you at all?`],
    options => [`Yes please. What are you selling?`, [...shop], `No thanks.`, [player => [Mood.neutral, `No thanks.`]]],
];

// Transcript:Rokuh (rev 15338814)
const rokuh = (shop: DialogueTree, player: Player): DialogueTree => [
    keeper => [
        Mood.neutral,
        `Come one, come all, buy my amazing choc ice invention here! Chocolate on the outside. Iced cream on the inside. Oh I also have some chocolate left over from making choc ices which I'm selling too.`,
    ],
    options => [
        `Cool I'd like to buy some.`,
        [...shop],
        `No thanks, I'm not interested.`,
        [player => [Mood.neutral, `No thanks, I'm not interested.`]],
        `How do you stop your icy snacks melting?`,
        [
            player => [
                Mood.neutral,
                `How do you stop your icy snacks melting? The middle of the desert is the last place I'd expect to see ice.`,
            ],
            keeper => [
                Mood.neutral,
                `It's quite a surprise, isn't it, my friend. I actually have this special magic box of ice, which I bought for a princely sum, from a strange man while adventuring in lands far away. He said it is imbued with some sort of powerful ice magic which keeps it cold all the time. I had never seen any ice magic before, it's clearly very rare and powerful, so I felt I had to buy it.`,
            ],
        ],
        ...askRokuh(player),
    ],
];

// Transcript:Seddu (rev 14305917)
const seddu = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `I buy and sell adventurer's equipment, do you want to trade?`],
    options => [`Yes please.`, [...shop], `No thank you.`, [player => [Mood.neutral, `No thank you.`]]],
];

// Transcript:Market seller (rev 15033330)
const marketSeller = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Greetings! Are you in need of provisions?`],
    options => [`Yes thank you.`, [...shop], `No thanks.`, [player => [Mood.neutral, `No thanks.`]]],
];

// Transcript:Bandit shopkeeper (rev 14289023)
const banditShopkeeper = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    keeper => [Mood.quiz, `Stuff for sale. You buying?`],
    options => [`Yes`, [...shop], `No`, [keeper => [Mood.neutral, `No? 'Bye then.`]]],
];

// Transcript:Raetul (rev 15255708)
const linenWorker = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    keeper => [Mood.quiz, `What can I do for you?`],
    options => [
        `What do you have for sale?`,
        [
            player => [Mood.quiz, `What do you have for sale?`],
            keeper => [Mood.quiz, `All sorts of things. Why don't you have a look?`],
            ...shop,
        ],
        `Nothing.`,
        [player => [Mood.neutral, `Nothing.`], keeper => [Mood.neutral, `Right...`]],
    ],
];

// Transcript:Ali the Barman (rev 15033375)
const aliTheBarman = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    keeper => [Mood.quiz, `Good day. Can I help you with anything?`],
    (options, tag_drink) => [
        `Yes, I'd like a drink please.`,
        [player => [Mood.neutral, `Yes, I'd like a drink please.`], ...shop],
        `What's going on in town?`,
        [
            player => [Mood.quiz, `What's going on in town?`],
            keeper => [Mood.neutral, `Nothing much really. About what you'd expect from a sleepy little town like ours.`],
            player => [Mood.quiz, `What about those two gangs? That seems exciting.`],
            keeper => [Mood.neutral, `They're paying customers, so I won't rock the boat if you don't mind.`],
            goto('tag_else'),
        ],
        `The 'Asp and Snake'? What a strange name for a bar.`,
        [
            player => [Mood.quiz, `The 'Asp and Snake'? What a strange name for a bar.`],
            keeper => [Mood.quiz, `Maybe around these parts. Were you expecting it to have 'Ali' in the name?`],
            keeper => [
                Mood.neutral,
                `I did think about calling it 'Ali's', but then it'd get confused with the Camel Shop, the Kebab House, the Mayor's residence...`,
            ],
            player => [Mood.neutral, `Yes, I get your point. It's a perfectly fine name.`],
            (keeper, tag_else) => [Mood.quiz, `Is there anything else I can help you with?`],
            options => [
                `No thanks, I'm ok.`,
                [player => [Mood.neutral, `No thanks, I'm ok. Thanks for your time.`]],
                `Yes, I'd like to talk about something else.`,
                [goto('tag_drink')],
            ],
        ],
    ],
];

// Lost City 377's bedabin_nomad.rs2, its moods too, and Transcript:Bedabin Nomad, with the question both games have for who looks for a Tenti pineapple
const ASKS_FOR_PINEAPPLE = `Do you know where I could get a tenti pineapple?`;
const bedabinNomad = (shop: DialogueTree, player: Player): DialogueTree => [
    keeper => [Mood.neutral, `Hello Effendi! How can I help you?`],
    (options, tag_menu) => [
        `What is this place?`,
        [
            player => [Mood.neutral, `What is this place?`],
            keeper => [
                Mood.neutral,
                `This is the camp of the Bedabin. Talk to our leader, Al Shabim, he'll be happy to chat. We can sell you very reasonably priced water...`,
            ],
            goto('tag_menu'),
        ],
        ...(stageOf(player) === Stage.wantsPineapple
            ? [
                  ASKS_FOR_PINEAPPLE,
                  [
                      player => [Mood.neutral, ASKS_FOR_PINEAPPLE],
                      keeper => [
                          Mood.neutral,
                          `Oooh, you're looking for a really very special item then! You must go and talk to our very illustrious leader, Al Shabim. He's located in the largest tent in our village.`,
                      ],
                  ],
              ]
            : []),
        `Where is the Shantay Pass?`,
        [
            player => [Mood.neutral, `Where is the Shantay Pass?`],
            keeper => [
                Mood.neutral,
                `It is North East of here effendi, across the trackless desert. It will be a thirsty trip, can I interest you in a drink?`,
            ],
            goto('tag_menu'),
        ],
        `What do you have to sell?`,
        [...shop],
        `Okay, thanks`,
        [player => [Mood.neutral, `Okay, thanks`]],
    ],
];

export default {
    pluginId: 'rs:desert_shopkeeper_talk',
    hooks: [
        shopkeeperTalk('rs:bedabin_nomad', bedabinNomad),
        shopkeeperTalk('rs:kazemde', kazemde),
        shopkeeperTalk('rs:rokuh', rokuh),
        shopkeeperTalk('rs:seddu', seddu),
        shopkeeperTalk('rs:market_seller', marketSeller),
        shopkeeperTalk('rs:bandit_shopkeeper', banditShopkeeper),
        shopkeeperTalk('rs:linen_worker', linenWorker),
        shopkeeperTalk('rs:ali_the_barman', aliTheBarman),
    ],
} as ContentPlugin;
