import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { COCKTAILS_LEARNED, COOKING_LEARNED, type Items, cocktailStep, cookingStep, giveAll, setCookingStep } from './gnome-training';

/**
 * Aluft Gianne snr. of the Grand Tree's restaurant, who since 7 August 2006 trains cooks for his son's food deliveries: Toad
 * Crunchies, Choc Chip Crunchies, a Toad Batta and a Cheese and Tomato Batta, the ingredients his, once; and then a hundred of
 * his dough in notes (tip.it's guide of 28 September 2006). His words are the OSRS wiki's Transcript:Aluft Gianne snr. (rev
 * 15255878), with "all over Runescape" as Blurberry has it on film.
 */
// UNVERIFIED (MT-48): the moods; that the batta tin comes with the toad batta's ingredients, unnamed in his line, as he speaks of "the batta tin you
// gave to me" after it; what the line is for a cheese and tomato batta's ingredients; and his last words to one whom Blurberry
// has recommended already, which are those he has later. A recording would settle them.
const COOK_BOOK = 'rs:gianne_s_cook_book';
const DOUGH = 'rs:gianne_dough';
const VOUCHER = 'rs:gianne_dough:noted';
const FREE_DOUGH = 100;
const TRAY = { mould: 'rs:crunchy_tray', choice: 'crunchy tray', words: 'crunchie tray' };
const TIN = { mould: 'rs:batta_tin', choice: 'batta tin', words: 'batta tin' };

interface Lesson {
    dish: string;
    premade: string;
    /** What the dish is called when it is the bar's own that is shown. */
    shown: string;
    mould: typeof TRAY;
    /** Before anything is said of the dish, with it or without. */
    greets: (player: Player) => DialogueTree;
    asks: DialogueTree;
    notYet: DialogueTree;
    handsOver: DialogueTree;
    says: string;
    praises: DialogueTree;
    gives?: { items: Items; says?: string; after: DialogueTree };
}

const beQuick: DialogueTree = [player => [Mood.sad, `I've not finished yet.`], aluft => [Mood.neutral, `Ok, be as quick as you can.`]];

const FIRST: Items = [
    ['rs:toads_legs', 2],
    ['rs:gnome_spice', 1],
    ['rs:equa_leaves', 1],
    [DOUGH, 1],
    [TRAY.mould, 1],
];

const LESSONS: Lesson[] = [
    {
        dish: 'rs:toad_crunchies',
        premade: 'rs:premade_t_d_crunch',
        shown: 'crunchies',
        mould: TRAY,
        greets: () => [player => [Mood.neutral, `Hi Mr Gianne.`]],
        asks: [aluft => [Mood.quiz, `So how did you get on with the toad crunchies?`]],
        notYet: [player => [Mood.sad, `Erm, I've not quite finished it yet.`], aluft => [Mood.neutral, `Ok, let me know when you have.`]],
        handsOver: [
            aluft => [Mood.quiz, `Call me Aluft. So how did you get on with the toad crunchies?`],
            player => [Mood.happy, `No problem, it was easy.`],
        ],
        says: 'You give Aluft the toad crunchies. He takes a bite...',
        praises: [
            aluft => [Mood.happy, `Not bad, not bad at all.`],
            aluft => [
                Mood.happy,
                `Ok, now for something you might prefer. Try making some chocolate chip crunchies for me. They're my favourite. Here's everything you need. You can re-use the spice from the last recipe - one tin goes a long way.`,
            ],
        ],
        gives: {
            items: [
                ['rs:chocolate_bar', 2],
                ['rs:chocolate_dust', 1],
                [DOUGH, 1],
            ],
            says: 'Aluft gives you two bars of chocolate, some chocolate dust, and some dough.',
            after: [player => [Mood.happy, `Ok Aluft, I'll be back soon.`]],
        },
    },
    {
        dish: 'rs:chocchip_crunchies',
        premade: 'rs:premade_ch_crunch',
        shown: 'crunchies',
        mould: TRAY,
        greets: () => [player => [Mood.neutral, `Hello Aluft.`], aluft => [Mood.quiz, `Hello there, how did you get on.`]],
        asks: [],
        notYet: [
            player => [Mood.sad, `I haven't made it yet.`],
            aluft => [Mood.neutral, `It's one trayful of chocolate chip crunchies that I need. Just follow the instructions carefully.`],
        ],
        handsOver: [player => [Mood.happy, `Here you go.`]],
        says: 'You give Aluft the chocolate crunchies. He takes a bite...',
        praises: [
            aluft => [Mood.happy, `Yes, yes, yes, that's superb. I'm really impressed.`],
            aluft => [Mood.quiz, `Ok then, can you make me a toad batta?  Here's what you need.`],
        ],
        gives: {
            items: [
                ['rs:cheese', 1],
                [DOUGH, 1],
                ['rs:equa_leaves', 1],
                ['rs:toads_legs', 1],
                ['rs:gnome_spice', 1],
                [TIN.mould, 1],
            ],
            says: `Aluft gives you some cheese, some dough, some equa leaves, a pair of toad's legs and some more gnome spice.`,
            after: [aluft => [Mood.neutral, `Let me know when the batta is ready.`]],
        },
    },
    {
        dish: 'rs:toad_batta',
        premade: 'rs:premade_t_d_batta',
        shown: 'toad batta',
        mould: TIN,
        greets: () => [
            player => [Mood.neutral, `Hi Mr Gianne.`],
            aluft => [Mood.neutral, `Aluft.`],
            player => [Mood.neutral, `Sorry, Aluft.`],
            aluft => [Mood.quiz, `So where's my toad batta?`],
        ],
        asks: [],
        notYet: beQuick,
        handsOver: [player => [Mood.happy, `Here you go, that was no problem.`]],
        says: 'You give Aluft the toad batta. He takes a bite...',
        praises: [
            aluft => [Mood.happy, `Ooh, that's some good toad. Very nice.`],
            aluft => [Mood.happy, `Let's see if you can make a cheese and tomato batta next.`],
        ],
        gives: {
            items: [
                [DOUGH, 1],
                ['rs:gnome_spice', 1],
                ['rs:cheese', 1],
                ['rs:tomato', 1],
                ['rs:equa_leaves', 1],
            ],
            says: 'Aluft gives you some dough, some gnome spice, some cheese, a tomato and some equa leaves.',
            after: [],
        },
    },
    {
        dish: 'rs:cheese_plus_tom_batta',
        premade: 'rs:premade_c_plus_t_batta',
        shown: 'cheese and tomato batta',
        mould: TIN,
        greets: player => [
            player => [Mood.neutral, `Hello again Aluft.`],
            aluft => [Mood.quiz, `Hello ${player.displayName} have you made my Cheese and tomato Batta?`],
        ],
        asks: [],
        notYet: beQuick,
        handsOver: [player => [Mood.happy, `Here, see what you think.`]],
        says: 'You give Aluft the batta. He sniffs it then takes a bite...',
        praises: [
            aluft => [Mood.happy, `Hmm, that's actually really good.`],
            aluft => [
                Mood.happy,
                `How about this? Hmmm. I think you may well be ready for real cooking. Well I'm happy to give you my recommendation to Jnr, if that's what you want.`,
            ],
            player => [Mood.happy, `Great thanks.`],
        ],
    },
];

/** The steps before his first lesson: not begun, and the cook book given. Past the last, his dough is still to be given. */
const READS_THE_BOOK = 1;
const FIRST_LESSON = 2;
const DOUGH_GIVEN = COOKING_LEARNED + 1;

const takesOn = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    aluft => [
        Mood.happy,
        `Well hello there. Are you hungry? If so you've come to the right place. Eat green, eat gnome cuisine. My waiter will be glad to take your order.`,
    ],
    player => [Mood.neutral, `Thanks.`],
    aluft => [
        Mood.happy,
        `On the other hand, if you're looking for some gnome cooking training, this is also the place to be. My son Lufty is looking for staff at the moment.`,
    ],
    options => [
        `No thanks, I'm no cook.`,
        [player => [Mood.neutral, `No thanks, I'm no cook.`], aluft => [Mood.neutral, `In that case, please eat and enjoy.`]],
        `Ok, I'll give it a go.`,
        [
            player => [Mood.happy, `Ok, I'll give it a go.`],
            aluft => [Mood.quiz, `Well that's great. I'm Aluft Gianne, owner of this restaurant, and you are...?`],
            player => [Mood.neutral, `Most people call me ${player.displayName}.`],
            aluft => [
                Mood.confused,
                `Really? Sorry, how rude of me. It just takes a little while to get used to the funny names you humans have.`,
            ],
            aluft => [
                Mood.neutral,
                `Of course if you're going to work for me I'll have to see what you're like first. Here, take a look at our menu.`,
            ],
            execute(() => {
                giveAll(player, [[COOK_BOOK, 1]]);
                setCookingStep(player, READS_THE_BOOK);
            }),
            text => `Aluft hands you a cook book.`,
            aluft => [Mood.neutral, `When you've had a look at the book, come back here and I'll let you prepare a few dishes.`],
            player => [Mood.neutral, `Ok then.`],
        ],
    ],
];

const firstLesson = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hi Mr. Gianne.`],
    aluft => [Mood.quiz, `Hello ${player.displayName}. So what did you think of the book?`],
    player => [Mood.confused, `I'm not too sure about toad's legs.`],
    aluft => [
        Mood.happy,
        `They're a gnome delicacy, very tasty. Chicken tastes like toad's legs you know. You'll love them. If I give you what you need, can you make me some Toad Crunchies?`,
    ],
    player => [Mood.neutral, `I'll give it a go.`],
    execute(() => {
        giveAll(player, FIRST);
        setCookingStep(player, FIRST_LESSON);
    }),
    text => `Aluft gives you two pairs of toad's legs, some gnome spice, some equa leaves, some dough and a crunchy tray.`,
    player => [Mood.happy, `Thanks.`],
    aluft => [
        Mood.neutral,
        `The dough is made according to a secret family recipe. If you need any more, I suggest you speak to Hudo the grocer. He's very reliable.`,
    ],
    aluft => [Mood.neutral, `Let me know how you get on.`],
];

const lostMould = (player: Player, { mould, choice, words }: typeof TRAY): DialogueTree => [
    options => [
        `I'm afraid I've lost the ${choice} you gave to me.`,
        [
            player => [Mood.sad, `I'm afraid I've lost the ${words} you gave to me.`],
            execute(() => giveAll(player, [[mould, 1]])),
            aluft => [Mood.neutral, `Ok, I'll give you another one. Obviously I can't expect you to cook without the proper utensils.`],
        ],
        `I've not finished yet.`,
        [player => [Mood.neutral, `I've not finished yet.`], aluft => [Mood.neutral, `Ok, well let me know when you're done.`]],
    ],
];

/** Once both have trained the player. */
const READY: DialogueTree = [
    aluft => [
        Mood.happy,
        `Blurberry tells me that you have finished training with him, so I think you're ready to do some work for my son Aluft Gianne Jnr. He is in charge of our new family venture: Gnome Food Delivery. There's good tips to be made if you make and deliver gnome foods - though you may have to travel all over Runescape to fulfil some of the other orders...`,
    ],
    player => [Mood.happy, `Sounds interesting....`],
    aluft => [Mood.neutral, `Go and have a chat with my son Lufty Jnr. and he'll fill you in with details.`],
];

const sendsToTheBar = (player: Player): DialogueTree => [
    aluft => [Mood.quiz, `Well your training with me is over ${player.displayName}. Are you interested in some work?`],
    player => [Mood.neutral, `I may be...`],
    aluft => [
        Mood.happy,
        `I think you're almost ready to do some work for my son Aluft Gianne Jnr. He is in charge of our new family venture: Gnome Food Delivery.  There's good tips to be made if you make and deliver gnome foods - though you may have to travel all over Runescape to fulfil some of the other orders...`,
    ],
    aluft => [
        Mood.neutral,
        `However, some of the orders Aluft aloft gets are for gnome cocktails, so if you want to work for Lufty, you'll need to undergo some basic cocktail making training. Go and have a chat with him. He's not that scary...`,
    ],
    player => [Mood.happy, `Thanks for your help!`],
];

/** The dough he parts with once, whether it is at the end of the training or on another day. */
const freeDough = (player: Player): DialogueTree => [
    aluft => [
        Mood.neutral,
        `Oh, one last thing. My special dough, can be occasionally tricky to get hold of. I wouldn't want to stop you from cooking gnome delicacies for want of dough!`,
    ],
    execute(() => {
        giveOrDrop(player, { itemId: gameId(VOUCHER), amount: FREE_DOUGH });
        setCookingStep(player, DOUGH_GIVEN);
    }),
    item => [gameId(DOUGH), `Aluft Gianne gives you a voucher for 100 balls of Gianne Dough.`],
    aluft => [
        Mood.neutral,
        `That should last you for a small while eh? That's all the free dough I'm going to give you so don't waste it!`,
    ],
    player => [Mood.happy, `Thanks!`],
];

const sendsOn = (player: Player): DialogueTree => [
    ...(cocktailStep(player) >= COCKTAILS_LEARNED ? READY : sendsToTheBar(player)),
    ...(cookingStep(player) < DOUGH_GIVEN ? freeDough(player) : []),
];

const lesson = (player: Player, step: number): DialogueTree => {
    const { dish, premade, shown, mould, greets, asks, notYet, handsOver, says, praises, gives } = LESSONS[step - FIRST_LESSON];
    if (!player.inventory.has(dish)) {
        const answer: DialogueTree = player.inventory.has(premade)
            ? [
                  player => [Mood.happy, `I think I've got one.`],
                  aluft => [
                      Mood.neutral,
                      `That looks identical to the ${shown} I cooked not five minutes ago. You'll have to prove to me that you can make one yourself if you want my recommendation.`,
                  ],
              ]
            : player.inventory.has(mould.mould)
              ? notYet
              : lostMould(player, mould);
        return [...greets(player), ...asks, ...answer];
    }
    return [
        ...greets(player),
        ...handsOver,
        execute(() => {
            if (player.removeFirstItem(gameId(dish)) === -1) {
                throw new Error(`${player.username} no longer holds the dish`);
            }
            setCookingStep(player, step + 1);
            giveAll(player, gives?.items ?? []);
        }),
        text => says,
        ...praises,
        ...(gives?.says ? [text => gives.says!] : []),
        ...(gives ? gives.after : sendsOn(player)),
    ];
};

const treeFor = (player: Player): DialogueTree => {
    const step = cookingStep(player);
    if (step === 0) {
        return takesOn(player);
    }
    if (step === READS_THE_BOOK) {
        return firstLesson(player);
    }
    return step < COOKING_LEARNED ? lesson(player, step) : sendsOn(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'aluft' }], treeFor(player));
};

export default {
    pluginId: 'rs:aluft_gianne_snr',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:aluft_gianne_snr',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
} as ContentPlugin;
