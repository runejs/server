import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { COOKING_LEARNED, type Items, cocktailStep, cookingStep, giveAll, setCocktailStep } from './gnome-training';

/**
 * Blurberry of the Grand Tree's bar (848), who since 7 August 2006 trains cocktail makers for Gianne jnr.'s food deliveries: a
 * Fruit Blast, a Pineapple Punch, a Wizard Blizzard and a Short Green Guy, the ingredients his, once. His words are the OSRS
 * wiki's Transcript:Blurberry (rev 15255720), and from the Fruit Blast on they are on film (28 May 2007, YouTube cC26OwAULXM),
 * which has "all over Runescape" where the wiki has Gielinor. Before that update he took orders for the bar (Lost City 377's
 * gnome_bar.rs2). Alfred Grimhand's Barcrawl comes first (alfred-grimhands-barcrawl.plugin.ts).
 */
// UNVERIFIED (MT-45): the moods, Lost City's where it has the line and else by the words; and what is said of a Pineapple Punch
// not made yet, the Wizard Blizzard's, as the transcript lacks it;
// and whom of the "[boys/girls]" he names to a man. A recording would settle them.
const GUIDE = 'rs:cocktail_guide';
const SHAKER = 'rs:cocktail_shaker';
const GLASS = 'rs:cocktail_glass';

interface Lesson {
    /** As he names it when he has it, and when he asks for it again. */
    called: string;
    drink: string;
    premade: string;
    greets: DialogueTree;
    /** What is said with none made yet, the shaker still there. */
    notYet: DialogueTree;
    handsOver: string;
    /** What he thinks of it, and what comes next. */
    praises: DialogueTree;
    /** What he gives for the next one, with the words for it, and what is said after. */
    gives?: { items: Items; says?: string; after: DialogueTree };
}

const notMadeYet = (called: string): DialogueTree => [
    player => [Mood.sad, `I haven't managed to make it yet.`],
    blurberry => [Mood.neutral, `Ok, it's one ${called} I need. Let me know when it's done.`],
];
const noFruitBlast: DialogueTree = [blurberry => [Mood.angry, `I don't know what you have there but it's no Fruit Blast!`]];

const FIRST: Items = [
    ['rs:lemon', 2],
    ['rs:orange', 1],
    ['rs:pineapple', 1],
    [SHAKER, 1],
    [GLASS, 1],
    ['rs:knife', 1],
];

const LESSONS: Lesson[] = [
    {
        called: 'Fruit Blast',
        drink: 'rs:fruit_blast',
        premade: 'rs:premade_fr_blast',
        greets: [blurberry => [Mood.neutral, `So where's my Fruit Blast?`]],
        notYet: noFruitBlast,
        handsOver: `Here you go.`,
        praises: [
            blurberry => [Mood.happy, `Hmmm... not bad, not bad at all.`],
            blurberry => [
                Mood.quiz,
                `Now can you make me a Pineapple Punch? I can give you what you need, but again I won't be able to give you any more if you make a mistake.`,
            ],
        ],
        gives: {
            items: [
                ['rs:pineapple', 3],
                ['rs:orange', 2],
                ['rs:lemon', 1],
                ['rs:lime', 1],
            ],
            says: `Blurberry gives you three pineapples, a pair of oranges, a lemon and a lime.`,
            after: [blurberry => [Mood.neutral, `Let me know when it's done.`]],
        },
    },
    {
        called: 'Pineapple Punch',
        drink: 'rs:pineapple_punch',
        premade: 'rs:premade_p_punch',
        greets: [player => [Mood.neutral, `Hello Blurberry.`], blurberry => [Mood.quiz, `How are you faring with the Pineapple Punch?`]],
        notYet: notMadeYet('Pineapple Punch'),
        handsOver: `Here you go.`,
        praises: [
            blurberry => [Mood.happy, `Not bad, not bad at all.... I can certainly sell drinks of that quality.`],
            blurberry => [Mood.happy, `Okay then let's try something with some real booze in it! Make me a Wizard Blizzard.`],
        ],
        gives: {
            items: [
                ['rs:vodka', 2],
                ['rs:gin', 1],
                ['rs:lemon', 1],
                ['rs:pineapple', 1],
                ['rs:lime', 2],
                ['rs:orange', 1],
            ],
            says: `Blurberry gives you some vodka, gin, a lemon, a pineapple, a pair of limes and an orange.`,
            after: [],
        },
    },
    {
        called: 'Wizard Blizzard',
        drink: 'rs:wizard_blizzard',
        premade: 'rs:premade_wiz_blz_d',
        greets: [
            player => [Mood.neutral, `Hello Blurberry.`],
            blurberry => [Mood.neutral, `Hello, how did it go with the Wizard Blizzard.`],
        ],
        notYet: notMadeYet('Wizard Blizzard'),
        handsOver: `Here, try some.`,
        praises: [
            blurberry => [Mood.happy, `Well that is both Wizardy and Blizzardy. You're quite a bartender.`],
            blurberry => [Mood.happy, `Okay, let's test you once more. Make me a SGG, then we'll see if you have what it takes.`],
            player => [Mood.confused, `A what?`],
            blurberry => [Mood.neutral, `A Short Green Guy, and don't bring me a gnome. Here's all you need.`],
        ],
        gives: {
            items: [
                ['rs:vodka', 1],
                ['rs:lime', 4],
                ['rs:equa_leaves', 1],
            ],
            after: [player => [Mood.neutral, `Ok, I'll try my best.`], blurberry => [Mood.neutral, `I'm sure you'll make a great barman.`]],
        },
    },
    {
        called: 'SGG',
        drink: 'rs:short_green_guy',
        premade: 'rs:premade_sgg',
        greets: [player => [Mood.neutral, `Hi Blurberry.`], blurberry => [Mood.quiz, `So, have you got my Short Green Guy?`]],
        // The Fruit Blast's, in the game itself
        notYet: noFruitBlast,
        handsOver: `Here you go.`,
        praises: [
            blurberry => [
                Mood.happy,
                `Ooh, that's a frisky little number. Very tart, how it should be. Excellent. Well I'm happy to recommend you to the Giannes. You truly are a gnomish bartender now..`,
            ],
        ],
    },
];

/** The steps before his first lesson: not begun, and the guide given. */
const READS_THE_GUIDE = 1;
const FIRST_LESSON = 2;

const takesOn = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    blurberry => [Mood.happy, `Well hello there traveller. If you're looking for a cocktail the barman will happily make you one.`],
    blurberry => [
        Mood.happy,
        `Or if you're looking for some training in cocktail making, then I'm your gnome! Aluft Gianne jnr. is looking for gnome cooks, barmen and barwomen to help in his new venture, so it's a useful skill to have. I'm sure the human ${player.appearance.gender === 0 ? 'girls' : 'boys'} will like it as well.`,
    ],
    options => [
        `No thanks, I prefer to stay this side of the bar.`,
        [player => [Mood.neutral, `No thanks, I prefer to stay this side of the bar.`]],
        `Ok then I'll give it a go.`,
        [
            player => [Mood.happy, `Ok then I'll give it a go.`],
            blurberry => [Mood.happy, `Excellent. It's not an easy job, I'll have to try you out first. I'm sure you'll be great though.`],
            execute(() => {
                giveAll(player, [[GUIDE, 1]]);
                setCocktailStep(player, READS_THE_GUIDE);
            }),
            blurberry => [
                Mood.happy,
                `Here, take this cocktail guide. The book tells you how to make all the cocktails we serve. I'll tell you what I need and you can make them.`,
            ],
            player => [Mood.happy, `Sounds easy enough.`],
            blurberry => [Mood.neutral, `Take a look at the book then come and talk to me.`],
        ],
    ],
];

const firstLesson = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello Blurberry.`],
    blurberry => [Mood.happy, `Hi, are you ready to make your first cocktail?`],
    player => [Mood.happy, `Absolutely.`],
    blurberry => [
        Mood.happy,
        `Ok then, to start with make a Fruit Blast. Here, you'll need these ingredients, but I'm afraid I can't give you any more if you mess up.`,
    ],
    execute(() => {
        giveAll(player, FIRST);
        setCocktailStep(player, FIRST_LESSON);
    }),
    text => `Blurberry gives you two lemons, one orange, one pineapple, a cocktail shaker, a glass and a knife.`,
];

const lostShaker = (player: Player): DialogueTree => [
    options => [
        `I'm afraid I lost the cocktail shaker you gave to me.`,
        [
            execute(() => giveAll(player, [[SHAKER, 1]])),
            blurberry => [
                Mood.happy,
                `I can see how that would make it hard to mix cocktails. I'll give you another one, but please try not lose any more.`,
            ],
        ],
        `I've not finished yet.`,
        [player => [Mood.neutral, `I've not finished yet.`], blurberry => [Mood.neutral, `Ok, well let me know when you're done.`]],
    ],
];

/** Once both have trained the player. */
const READY: DialogueTree = [
    blurberry => [
        Mood.happy,
        `Aluft Gianne Snr. tells me that you have finished training with him, so I think you're ready to do some work for Aluft Gianne Jnr. He is in charge of the new Gnome Food Delivery service. I've heard there are good tips to be made if you make and deliver gnome foods - though you may have to travel all over Runescape to fulfill some of the other orders...`,
    ],
    player => [Mood.happy, `Sounds interesting....`],
    blurberry => [Mood.neutral, `Go and have a chat with my young Lufty Jnr. and he'll fill you in with details.`],
];

const sendsToTheChef = (player: Player): DialogueTree => [
    blurberry => [Mood.quiz, `Well your training is over ${player.displayName}. Are you interested in some work?`],
    player => [Mood.neutral, `I may be...`],
    blurberry => [
        Mood.happy,
        `I think you're almost ready to do some work for Aluft Gianne Jnr. He is in charge of a new family venture: Gnome Food Delivery. There are good tips to be made if you make and deliver gnome foods - though you may have to travel all over Runescape to fulfil some of the other orders...`,
    ],
    blurberry => [
        Mood.neutral,
        `However, you'll need some basic gnome cooking training if you want to work for Lufty. Go and have a chat with his Dad, Aluft Gianne Snr. He'll tell you what you need to do.`,
    ],
    player => [Mood.happy, `Thanks for your help!`],
];

const sendsOn = (player: Player): DialogueTree => (cookingStep(player) >= COOKING_LEARNED ? READY : sendsToTheChef(player));

const lesson = (player: Player, step: number): DialogueTree => {
    const { called, drink, premade, greets, notYet, handsOver, praises, gives } = LESSONS[step - FIRST_LESSON];
    if (!player.inventory.has(drink)) {
        const answer: DialogueTree = player.inventory.has(premade)
            ? [
                  player => [Mood.happy, `I think I've got one.`],
                  blurberry => [
                      Mood.happy,
                      `No, I need you to make the ${called} yourself. I'm afraid it doesn't really work if you try to sell the bar its own drinks.`,
                  ],
              ]
            : player.inventory.has(SHAKER)
              ? notYet
              : lostShaker(player);
        return [...greets, ...answer];
    }
    return [
        ...greets,
        player => [Mood.happy, handsOver],
        execute(() => {
            if (player.removeFirstItem(gameId(drink)) === -1) {
                throw new Error(`${player.username} no longer holds the ${called}`);
            }
            setCocktailStep(player, step + 1);
            // The glass comes back empty, to pour the next one in
            giveAll(player, [[GLASS, 1], ...(gives?.items ?? [])]);
        }),
        text => `You give Blurberry the ${called}. He takes a sip...`,
        ...praises,
        ...(gives?.says ? [text => gives.says!] : []),
        ...(gives ? gives.after : sendsOn(player)),
    ];
};

const treeFor = (player: Player): DialogueTree => {
    const step = cocktailStep(player);
    if (step === 0) {
        return takesOn(player);
    }
    if (step === READS_THE_GUIDE) {
        return firstLesson(player);
    }
    return step < FIRST_LESSON + LESSONS.length ? lesson(player, step) : sendsOn(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'blurberry' }], treeFor(player));
};

export default {
    pluginId: 'rs:blurberry',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:blurberry', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
} as ContentPlugin;
