import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { COCKTAILS_LEARNED, COOKING_LEARNED, cocktailStep, cookingStep } from '@plugins/npcs/gnome-stronghold/gnome-training';
import { Mood } from '@plugins/quests/mesanim';
import { BOX, watchClock } from './clock';
import { type Kind, customerOf } from './customers';
import { orderedOf, phraseOf } from './menu';
import { MOST_CREDITS, type Order, accept, creditsOf, deliveriesOf, inMinutes, offer, orderOf, refuse, refusedFor } from './orders';
import { TOKEN, tokenAwaits } from './token';

/**
 * Gianne jnr., who takes Aluft Aloft's orders over the telephone and hands them out. His words are the OSRS wiki's
 * Transcript:Gianne jnr. (rev 15096122), with "all over Runescape" as Blurberry has it on film.
 */
// UNVERIFIED (MT-51): the faces; what he says to somebody who is on an order still, to whom he tells it again here, with a new
// box for a lost one; and, "to be within 5 minutes" as his words have it for both kinds though the manual gives an easy one
// 1-2 minutes, that he counts the minutes left down from two for an easy one. A recording would settle them.
const COOKING_LEVEL = 29;
const JOB = `I'm ready to take an order now...`;

const isTrained = (player: Player): boolean => cocktailStep(player) >= COCKTAILS_LEARNED && cookingStep(player) >= COOKING_LEARNED;

const WORK: DialogueTree = [
    gianne => [
        Mood.neutral,
        `Once you are working for us, I will give you a choice of either an easy or hard job. I will then ask you to make a piece of Gnome Cuisine, and tell you who ordered it, with some information about how to find him or her. Don't take too long, the order is only valid for a short period of time.`,
    ],
    gianne => [
        Mood.neutral,
        `If you complete the delivery successfully, you will be given a tip by the customer and credit towards your own 'free delivery token'.`,
    ],
];

const QUESTIONS: Record<string, DialogueTree> = {
    "What's the difference between an easy and a hard job?": [
        player => [Mood.quiz, `What's the difference between an easy and a hard job?`],
        gianne => [
            Mood.neutral,
            `The foods that you need to cook for the easy jobs are more straight forward than the hard ones, and the customers will be within the Gnome Stronghold, or one of the Gnome Glider Pilots on duty. You will get one credit for completing a delivery, and the tips you get will be a small amount of cash.`,
        ],
        gianne => [
            Mood.neutral,
            `The hard jobs could require you to cook any piece of gnome cuisine or cocktail. The customers could be anywhere in Runescape, If you are going to complete the delivery in time, you'll probably have to use some form of transport. Gnome gliders are especially useful here.`,
        ],
        gianne => [
            Mood.neutral,
            `For the hard jobs you will be given more time to complete the delivery though. You get three credits for completing it, and the tips you get tend to be useful objects, and even a few unusual items, that you won't be able to get hold of anywhere else!`,
        ],
    ],
    'What are these free delivery tokens?': [
        player => [Mood.quiz, `What are these free delivery tokens?`],
        gianne => [
            Mood.happy,
            `I'll give you a free delivery token when you earn 12 credits. You can then use the token to make a food order yourself! This is a great privilege, we normally only deliver to gnomes. You may only have one token at a time, and they are non-transferrable.`,
        ],
        gianne => [
            Mood.neutral,
            `If you gain more credits then for every 12 extra credits you earn, you will receive an extra item of food or drink per delivery, up to a maximum of ten items. You can continue to make deliveries after this, but you will not get any more credits - just the normal tip and cooking training.`,
        ],
        gianne => [
            Mood.neutral,
            `Once you call for a delivery your token will be used up, and you'll have to earn another one, if you want another delivery.`,
        ],
    ],
    'Will this help me with my cooking?': [
        player => [Mood.quiz, `Will this help me with my cooking?`],
        gianne => [
            Mood.neutral,
            `You will be able to develop your cooking skills during deliveries - you'll get the normal training for making the items, but also a bonus for successfully delivering the goods.`,
        ],
    ],
};

const EASY = `I think I'll warm up with an easy one.`;
const HARD = `The edge of the world is no limit for Aluft Aloft Food Deliveries!`;
const REMINDER = `I could do with a reminder of how this game works.`;

type Say = (tree: DialogueTree) => Promise<boolean>;
type Next = 'job' | 'reminder' | null;

/** The questions about the work, over and over, until the player has a job in mind or none. */
const explain = async (say: Say, opening: DialogueTree): Promise<Next> => {
    let before = opening;
    for (;;) {
        let asked: string | undefined;
        let next: Next = null;
        const heard = await say([
            ...before,
            options => [
                ...Object.keys(QUESTIONS).flatMap((question): (string | DialogueTree)[] => [question, [execute(() => (asked = question))]]),
                `I'm ready to take a job on now.`,
                [execute(() => (next = 'job'))],
                `I've changed my mind, there's something else I need to do now.`,
                [],
            ],
        ]);
        if (!heard || !asked) {
            return heard ? next : null;
        }
        before = QUESTIONS[asked];
    }
};

const untrained = (player: Player): DialogueTree =>
    player.skills.getLevel(Skill.COOKING, true) < COOKING_LEVEL
        ? [
              gianne => [
                  Mood.sad,
                  `I'm afraid you don't have the required cooking experience for this job. If you want to work for me you'll have to train up to level 29 cooking, talk to my father Aluft Gianne snr. for cooking training and Blurberry the barman for cocktail making training. Once I get recommendations from both of them, you'll be able to start work for me.`,
              ],
          ]
        : [
              gianne => [
                  Mood.sad,
                  `I'm afraid you don't have the required training for this job. If you want to work for me you'll have to talk to my father Aluft Gianne snr. for cooking training and Blurberry the barman for cocktail making training. Once I get recommendations from both of them, you'll be able to start work for me.`,
              ],
              player => [Mood.quiz, `So that's Aluft Gianne snr. for cooking training, and Blurberry for Cocktail training?`],
              gianne => [Mood.happy, `That's right - Good luck!`],
          ];

/** An order, taken or turned down; one that is neither is offered again. */
const offers = (player: Player, kind: Kind): DialogueTree => {
    const order: Order = offer(player, kind);
    const customer = customerOf(order.customer)!;
    const wants = `${customer.called ?? customer.name} wants ${phraseOf(orderedOf(order.dish))}`;
    const taken = execute(() => {
        accept(player, order);
        giveOrDrop(player, { itemId: gameId(BOX), amount: 1 });
        void watchClock(player);
    });
    const refused = execute(() => refuse(player, order));
    if (kind === 'easy') {
        const go: DialogueTree = [taken, gianne => [Mood.happy, `You'd better get a move on then. The clock is already running!`]];
        return [
            gianne => [Mood.neutral, wants],
            gianne => [Mood.neutral, customer.hint],
            options =>
                titled('Take this order?', [
                    `Easy-peasy! I'll get started.`,
                    [player => [Mood.happy, `Easy-peasy! I'll get started.`], ...go],
                    `I don't think I can complete this one.`,
                    [
                        player => [Mood.sad, `I don't think I can complete this one.`],
                        gianne => [
                            Mood.neutral,
                            `Are you sure you want to turn this order down, you'll have to wait 5 minutes before I can give you another easy order. I may have a hard one available for you though...`,
                        ],
                        options =>
                            titled('Do you want to refuse this order', [
                                `I'll take this order then!`,
                                [player => [Mood.happy, `I'll take this order then!`], ...go],
                                `Yes I'm sure.`,
                                [
                                    refused,
                                    gianne => [
                                        Mood.angry,
                                        `Fine, your loss. If you want another easy job one come back in five minutes and maybe I'll be able to find you one.`,
                                    ],
                                ],
                            ]),
                    ],
                ]),
        ];
    }
    const go: DialogueTree = [
        player => [Mood.happy, `Easy-peasy! I'm on the job.`],
        taken,
        gianne => [Mood.happy, `You'd better get started, you have a long way to go...`],
    ];
    return [
        gianne => [Mood.neutral, `${wants}.`],
        gianne => [Mood.neutral, customer.hint],
        gianne => [
            Mood.quiz,
            `Are you willing to take this order on? If you turn it down you'll have to wait five minutes for another hard delivery.`,
        ],
        options =>
            titled('Take this order?', [
                `Easy-peasy! I'm on the job.`,
                go,
                `I won't be able to do this order.`,
                [
                    player => [Mood.sad, `I won't be able to do this order.`],
                    gianne => [
                        Mood.neutral,
                        `Are you sure you want to turn this order down, you'll have to wait 5 minutes for another hard order, although I may be able to give you an easy one.`,
                    ],
                    options =>
                        titled('Do you want to refuse this order', [
                            `I'll take this order then!`,
                            go,
                            `Yes I'm sure.`,
                            [
                                player => [Mood.neutral, `Yes I'm sure.`],
                                refused,
                                gianne => [
                                    Mood.angry,
                                    `Fine, your loss. I may have an easier job for you, since you chickened out of that one, If you want another hard one come back in five minutes and maybe I'll be able to find you a something.`,
                                ],
                            ],
                        ]),
                ],
            ]),
    ];
};

const OTHER: Record<Kind, Kind> = { easy: 'hard', hard: 'easy' };

/** Which kind of job the player takes on, of those there are. */
const chooses = (player: Player, says: DialogueTree, picked: (kind: Kind) => void, reminded: () => void): DialogueTree => {
    const wait: Record<Kind, number> = { easy: refusedFor(player, 'easy'), hard: refusedFor(player, 'hard') };
    if (wait.easy && wait.hard) {
        const left = inMinutes(Math.min(wait.easy, wait.hard));
        return [
            gianne => [
                Mood.sad,
                `Since you've refused both the last hard and easy job I've offered you, you'll have to wait for new orders to come through - come back in ${left}.`,
            ],
        ];
    }
    const reminder: DialogueTree = [player => [Mood.neutral, REMINDER], execute(reminded)];
    if (wait.easy || wait.hard) {
        const gone: Kind = wait.easy ? 'easy' : 'hard';
        const there = OTHER[gone];
        return [
            gianne => [
                Mood.neutral,
                gone === 'easy'
                    ? `Since you've just refused an easy job, I only have a hard job available for you at the moment.  If you want to wait for another easy one - come back in ${inMinutes(wait.easy)}.`
                    : `Since you've just refused a hard job, I only have a easy job available for you at the moment.  If you want to wait for another hard one - come back in ${inMinutes(wait.hard)}.`,
            ],
            options =>
                titled(`Do you want to take the ${there} job?`, [
                    `I'll give it a go.`,
                    [player => [Mood.happy, `I'll give it a go.`], execute(() => picked(there))],
                    REMINDER,
                    reminder,
                    gone === 'easy' ? `I think I'll wait for another easy one.` : `I think I'll wait for another hard job.`,
                    [],
                ]),
        ];
    }
    return [
        ...says,
        options =>
            titled('Do you want to take on an easy or a hard delivery?', [
                EASY,
                [player => [Mood.happy, EASY], execute(() => picked('easy'))],
                HARD,
                [player => [Mood.happy, HARD], gianne => [Mood.happy, `That's the spirit!`], execute(() => picked('hard'))],
                REMINDER,
                reminder,
            ]),
    ];
};

const takeAJob = async (player: Player, say: Say): Promise<void> => {
    let says: DialogueTree = [player => [Mood.neutral, JOB]];
    for (;;) {
        if (!isTrained(player)) {
            await say([...says, ...untrained(player)]);
            return;
        }
        let kind: Kind | undefined;
        let wantsReminder = false;
        const heard = await say(
            chooses(
                player,
                says,
                picked => (kind = picked),
                () => (wantsReminder = true),
            ),
        );
        if (!heard) {
            return;
        }
        if (kind) {
            await say(offers(player, kind));
            return;
        }
        if (!wantsReminder || (await explain(say, WORK)) !== 'job') {
            return;
        }
        says = [player => [Mood.neutral, JOB]];
    }
};

const welcome = async (player: Player, say: Say): Promise<void> => {
    let interested = false;
    const heard = await say([
        gianne => [
            Mood.happy,
            `Hello, welcome to Aluft Aloft, the gnome food delivery service. We deliver gnome foods to customers all over Runescape. Do you want a job? We are always looking for new staff.`,
        ],
        options => [`Yes, tell me more.`, [execute(() => (interested = true))], `Not right now, thanks.`, []],
    ]);
    if (!heard || !interested) {
        return;
    }
    const next = await explain(say, [
        player => [Mood.happy, `Yes, tell me more.`],
        gianne => [
            Mood.neutral,
            `First of all you will need some basic Gnome Cooking and Cocktail making training. Go and talk to my Father, Aluft Gianne snr. and Blurberry, if you haven't already, and they'll tell you what you need to do.`,
        ],
        gianne => [Mood.neutral, `Once you have got recommendations from both of them I'd be happy to take you on at Aluft Aloft!`],
        ...WORK,
        execute(() => (deliveriesOf(player).told = true)),
    ]);
    if (next === 'job') {
        await takeAJob(player, say);
    }
};

const tokenEarned = (player: Player): DialogueTree => [
    execute(() => giveOrDrop(player, { itemId: gameId(TOKEN), amount: 1 })),
    gianne => [
        Mood.happy,
        `Well done. You have worked hard for Aluft Aloft Delivery, and as a reward you are now eligible for a food delivery token that you can use to get food delivered to you!`,
    ],
    options =>
        titled('Do you want me to explain how to use the token?', [
            `Yes, please.`,
            [
                player => [Mood.happy, `Yes, please.`],
                gianne => [
                    Mood.neutral,
                    `If you activate your token, a delivery rider will arrive and try to deliver some food to you. This uses up your token. If you want another delivery, you will have to earn more credits from Aluft jnr.`,
                ],
                gianne => [
                    Mood.neutral,
                    `You may only have one token at a time. When you first earn a delivery token (having gained 12 delivery credits, you will be able to receive a single random gnome food or cocktail as your order. If you continue to earn credits, you will receive an extra random item per 12 credits.`,
                ],
                gianne => [
                    Mood.neutral,
                    `If you have enough credits to get more than 10 you can still play the game, but you will not get any more delivery credits - you may pick up a nice tip though.`,
                ],
                gianne => [Mood.neutral, `These tokens are not transferrable by the way - this is just a bonus for hard workers!`],
            ],
            `No I already know.`,
            [player => [Mood.neutral, `No I already know.`]],
        ]),
];

const onAnOrder = (player: Player): DialogueTree => {
    const { customer: npc, dish } = orderOf(player)!;
    const customer = customerOf(npc)!;
    if (!player.inventory.has(BOX) && !player.bank.has(BOX)) {
        giveOrDrop(player, { itemId: gameId(BOX), amount: 1 });
    }
    return [
        gianne => [Mood.neutral, `${customer.called ?? customer.name} wants ${phraseOf(orderedOf(dish))}.`],
        gianne => [Mood.neutral, customer.hint],
        gianne => [Mood.neutral, `You'd better get a move on then. The clock is already running!`],
    ];
};

const talk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const say: Say = tree => dialogue([player, { npc: npc as Npc, key: 'gianne' }], tree);
    if (orderOf(player)) {
        await say(onAnOrder(player));
    } else if (tokenAwaits(player)) {
        await say(tokenEarned(player));
    } else if (!deliveriesOf(player).told) {
        await welcome(player, say);
    } else if (creditsOf(player) >= MOST_CREDITS) {
        let goesOn = false;
        await say([
            gianne => [
                Mood.happy,
                `Clearly you are a very hard worker - I think you need a holiday. You have collected all the tokens I can give you. Of course, if you use the tokens up, you can come back and do some more deliveries. I can still give you a job if you're really keen, but you'll only be able to collect tips.`,
            ],
            options => [JOB, [execute(() => (goesOn = true))], `I'll pass in that case.`, []],
        ]);
        if (goesOn) {
            await takeAJob(player, say);
        }
    } else {
        await takeAJob(player, say);
    }
};

export default {
    pluginId: 'rs:gianne_jnr',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:gianne_jnr',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
} as ContentPlugin;
