import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { type HuntState, Stage, WISHES, isDone, stageOf, stateOf, update } from './stages';

/** Rantz's daughter and son, in their cave: fycie.rs2 and bugs.rs2. What each sells is sold once. */
interface Ware {
    price: number;
    /** What is shown, and what it is called. */
    shown: DialogueTree;
    called: string;
    counted: string;
    paid: DialogueTree;
    sold: [key: string, amount: number][];
    /** Lost City's Bugs looks for the note and never makes it; Old School has his line for it. */
    notes: HuntState;
}
const COINS = 'rs:coins';
const HELP = `That's right... I'm making some 'stabbers' for Rantz.`;
const CANT = `Er, sorry, I can't give you that many...`;

const sells = (player: Player, greets: string, { price, shown, called, counted, paid, sold, notes }: Ware): DialogueTree => {
    const willPay = `Ok, I'll give you ${price} bright pretties.`;
    return [
        child => [Mood.neutral, greets],
        player => [Mood.happy, HELP],
        child => [
            Mood.neutral,
            `Dat's great...Dad want's to hunt da chompy... Da chompy is our bestest yumms! Yous needies da scratchers for makin' dem huh? I's wants some bright pretties for em!`,
        ],
        ...shown,
        player => [Mood.neutral, `How many 'bright pretties' do you want?`],
        child => [Mood.neutral, counted],
        options => [
            willPay,
            [
                player => [Mood.sad, willPay],
                leadTo(() =>
                    player.inventory.amount(gameId(COINS)) < price
                        ? [
                              child => [
                                  Mood.sad,
                                  `You's not got da bright pretties... I wants da bright pretties..you not get no ${called} wid'out da bright pretties.`,
                              ],
                          ]
                        : [
                              execute(() => {
                                  takeItems(player, gameId(COINS), price);
                                  sold.forEach(([key, amount]) => giveOrDrop(player, { itemId: gameId(key), amount }));
                                  update(player, notes);
                              }),
                              ...paid,
                              child => [Mood.happy, `Ok, dat's a good 'un, I got da bright pretties and you got da ${called}!`],
                          ],
                ),
            ],
            CANT,
            [player => [Mood.neutral, CANT], child => [Mood.angry, `Well, you not have da ${called} den!`]],
        ],
    ];
};
const quickHands = (says: string, whose: string, who: string, coins: number): string =>
    `${says}\n<col=0000ff>~ ${whose[0].toUpperCase() + whose.slice(1)} quickly opens and closes ${who === 'she' ? 'her' : 'his'} hands in front ~\n<col=0000ff>~ of you to indicate a number of bright pretties. ~\n<col=0000ff>~ It looks like ${who} wants ${coins} gold coins.~`;

const FEATHERS: Ware = {
    price: 50,
    called: 'flufsies',
    shown: [item => ['rs:feather', `Fycie shows you the flufsies...you count 25 of them.`]],
    counted: quickHands(`Mee's wants lots of bright pretties, this many!`, 'Fycie', 'she', 50),
    paid: [items => ['rs:feather', COINS, `You offer the 50 coins for the 25 flufsies.`]],
    sold: [['rs:feather', 25]],
    notes: { hasBoughtFeathers: true },
};
const TOOLS: Ware = {
    price: 10,
    called: 'scratchers',
    shown: [items => ['rs:chisel', 'rs:knife', `Bugs shows you a chisel and a knife.`]],
    counted: quickHands(`Bugs wants lots of bright pretties, this many!`, 'Bugs', 'he', 10),
    paid: [items => ['rs:chisel', COINS, `You offer the 10 coins for the tools.`]],
    sold: [
        ['rs:chisel', 1],
        ['rs:knife', 1],
    ],
    notes: { hasBoughtTools: true },
};

const AS_THEY_SAY_IT = { equa_leaves: 'equa leaves', cabbage: 'cabbage', tomato: 'tomato', doogle_leaves: 'doogle leaves' } as const;
/** Chosen as they are first asked, and so for good. */
const wishOf = <Whose extends 'bugs' | 'fycie'>(player: Player, whose: Whose): (typeof AS_THEY_SAY_IT)[keyof typeof AS_THEY_SAY_IT] => {
    const { wishes = {} } = stateOf(player);
    const wish = wishes[whose] ?? WISHES[whose][randomBetween(0, 1)];
    update(player, { wishes: { ...wishes, [whose]: wish } });
    return AS_THEY_SAY_IT[wish];
};

const PLAYS_WITH: DialogueTree = [player => [Mood.neutral, `Rantz said that you play with the 'fatsy toadies', what are they?`]];
const isAskedOfToads = (stage: number): boolean => stage === Stage.heardOfToads || stage === Stage.movedRock;
const NO_MORE = (called: string): DialogueTree => [
    child => [
        Mood.neutral,
        `I's sorry creature, I don't got no more ${called}! But I got lots of bright pretties! Hope you's get da stabbers for Dad soonly!`,
    ],
];
const THANKS: DialogueTree = [child => [Mood.neutral, `Thanks for da chompy, it was deloverly!`]];

const fycie = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        return THANKS;
    }
    if (stage === Stage.notStarted) {
        return [child => [Mood.neutral, `You's better talk to Dad, We not talk to wierdly\n'umans.`]];
    }
    if (stage === Stage.started) {
        return stateOf(player).hasBoughtFeathers
            ? NO_MORE('flufsies')
            : sells(player, `Hey you Creature, I know's what you is You's a\n'uman!`, FEATHERS);
    }
    if (isAskedOfToads(stage)) {
        return [
            ...PLAYS_WITH,
            child => [
                Mood.neutral,
                `Oh we sometimes is using blower on da toadies but Dad don't let us get in da locksy bocksy no more. He, he, big chuklees when make da toadies fat on da swampy gas.`,
            ],
        ];
    }
    if (stage === Stage.isToCook) {
        const wish = wishOf(player, 'fycie');
        return [
            child => [
                Mood.neutral,
                `Dad say's you's roastling da chompy for us! Slurp!\nMe's wants ${wish} wiv mine! Yummy, can't wait\nto eats it.`,
            ],
        ];
    }
    return [child => [Mood.neutral, `You's better talk to Dad, him chasey sneaky chompy.`]];
};

const TALK_TO_DAD: DialogueTree = [child => [Mood.neutral, `You's better talk to Dad, him chasey sneaky da chompy.`]];
const bugs = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        return THANKS;
    }
    if (stage === Stage.notStarted) {
        return TALK_TO_DAD;
    }
    if (stage === Stage.started) {
        if (player.inventory.has('rs:chisel') && player.inventory.has('rs:knife')) {
            return TALK_TO_DAD;
        }
        return stateOf(player).hasBoughtTools
            ? NO_MORE('scratchers')
            : sells(player, `Hey you Creature, Dad says you's is gonna get da stabbers!`, TOOLS);
    }
    if (isAskedOfToads(stage)) {
        return [
            ...PLAYS_WITH,
            child => [
                Mood.neutral,
                `Oh we sometimes use da blower on da toadies but Dad don't let us get in da locked box no more. He, he, it was good fun making da toadies fat on da swamp gas.`,
            ],
        ];
    }
    if (stage === Stage.knowsClearing) {
        return [child => [Mood.neutral, `You's better talk to Dad, he might have something for you to do.`]];
    }
    if (stage === Stage.isToCook) {
        const wish = wishOf(player, 'bugs');
        return [
            child => [
                Mood.neutral,
                `Dad say's you's making da chompy for us! Slurp! Me's\nhas to have ${wish} wiv mine! Chompy is our\nfavourite yummms!`,
            ],
        ];
    }
    return [child => [Mood.neutral, `Have you talked to Dad, he might have something for you to do.`]];
};

export const FYCIE = 'rs:fycie';
export const BUGS = 'rs:bugs';
const talk =
    (tree: (player: Player) => DialogueTree) =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        await dialogue([player, { npc, key: 'child' }], tree(player));
    };
export const talkToFycie = talk(fycie);
export const talkToBugs = talk(bugs);
