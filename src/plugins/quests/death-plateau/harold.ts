import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { askNumber } from '@plugins/npcs/ask-number';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { type Outcome, plays } from './dice';
import {
    COINS,
    COMBINATION,
    IN_BOX,
    IOU,
    LOW_IN_BOX,
    Stage,
    carries,
    getsHaroldDrunk,
    goesFrom,
    haroldIsDrunk,
    haroldOwes,
    haroldsMoney,
    isDone,
    owns,
    setHaroldsMoney,
    stageOf,
} from './stages';

/** Harold, who lost the combination: death_harold.rs2. */
const ALE = 'rs:asgarnian_ale';
const BLURBERRY_SPECIALS = ['rs:blurberry_special', 'rs:premade_burb_sp'];
/** Anything of these held out to him has him asked whether he wants a drink. */
export const DRINKS = [
    ALE,
    ...BLURBERRY_SPECIALS.slice(0, 1),
    'rs:beer',
    'rs:wizards_mind_bomb',
    'rs:dwarven_stout',
    'rs:dragon_bitter',
    'rs:grog',
];
const MOST = 1000;
/** Coins drawn as a heap (coins_250). */
const HEAP = 'rs:coins:stack_250';
const DRINKS_UP = 829;
const SEES_STARS = { id: 80, delay: 0, height: 124 };

/** What a talk with him leads to when its last box is gone. */
type Next = 'gamble' | 'ale' | 'special' | 'choose' | undefined;

const COMBO = `Where were you when you last had the combination?`;
const GAMBLE = `Would you like to gamble?`;
const DRINK = `Can I buy you a drink?`;
const DUTY = `You're the guard that was on duty last night?`;

const speaks = async (player: Player, npc: Npc, tree: (goesOn: (next: Next) => Function) => DialogueTree): Promise<Next> => {
    let next: Next;
    await dialogue(
        [player, { npc, key: 'harold' }],
        tree(to => execute(() => (next = to)) as unknown as Function),
    );
    return next;
};

const chooses = (player: Player, goesOn: (next: Next) => Function): DialogueTree => [
    options => [
        ...(stageOf(player) <= Stage.hasIou
            ? [
                  COMBO,
                  [
                      player => [Mood.neutral, COMBO],
                      ...(haroldIsDrunk(player)
                          ? [
                                harold => [Mood.drunk, `Hmm...!`],
                                harold => [Mood.drunk, `Er...!`],
                                harold => [Mood.drunk, `What wash the queshtion?`],
                            ]
                          : [
                                harold => [
                                    Mood.sad,
                                    `I honestly don't know! I've looked everywhere. I've searched the castle and my room!`,
                                ],
                                player => [Mood.neutral, `Have you tried looking between here and the castle?`],
                                harold => [Mood.sad, `Yeah, I tried that.`],
                                harold => [Mood.sad, `I need another beer.`],
                            ]),
                  ],
              ]
            : []),
        GAMBLE,
        [player => [Mood.neutral, GAMBLE], goesOn('gamble')],
        DRINK,
        [leadTo(() => offersDrink(player, goesOn))],
    ],
];

/** Asked what he will have: the ale; and once he has had it for the player's counsel, something stronger. */
const offersDrink = (player: Player, goesOn: (next: Next) => Function): DialogueTree => {
    const fetches = player => [Mood.happy, `I'll go and get you one.`];
    if (haroldIsDrunk(player)) {
        return [player => [Mood.neutral, DRINK], harold => [Mood.drunk, `I fink I've had enough!`]];
    }
    if (stageOf(player) === Stage.boughtHimAle) {
        return [
            player => [Mood.neutral, DRINK],
            harold => [Mood.happy, `Sounds good! I normally drink Asgarnian Ale but you know what?`],
            player => [Mood.confused, `What?`],
            harold => [
                Mood.happy,
                `I really fancy one of those Blurberry Specials. I never get over to the Gnome Stronghold so I haven't had one for ages!`,
            ],
            ...(BLURBERRY_SPECIALS.some(key => carries(player, key)) ? [goesOn('special')] : [fetches]),
        ];
    }
    return [
        player => [Mood.neutral, DRINK],
        harold => [Mood.happy, `Now you're talking! An Asgarnian Ale please!`],
        ...(carries(player, ALE) ? [goesOn('ale')] : [fetches]),
    ];
};

const knowsNoMore = (player: Player): DialogueTree => {
    const hasSaidNo = stageOf(player) === Stage.askedHarold;
    return [
        player => [Mood.neutral, DUTY],
        ...(hasSaidNo
            ? [harold => [Mood.angry, `I said I don't want to talk about it!`]]
            : [
                  harold => [Mood.sad, `Yeah.`],
                  player => [Mood.neutral, `Denulth said that you lost the combination to the equipment room?`],
                  execute(() => goesFrom(player, Stage.askedEohric, Stage.askedHarold)),
                  harold => [Mood.angry, `I don't want to talk about it!`],
              ]),
    ];
};

/** The IOU lost: he writes another, or, once it is known for what it is, gives back the combination. */
const writesAnother = (player: Player): DialogueTree => {
    const isKnown = stageOf(player) >= Stage.hasCombination;
    const [itemKey, line] = isKnown
        ? [COMBINATION, 'Harold has given you the IOU, which you know is the combination.']
        : [IOU, 'Harold has given you an IOU scribbled on some paper.'];
    return [
        player => [Mood.confused, `I've lost the IOU you gave me.`],
        harold => [haroldIsDrunk(player) ? Mood.drunk : Mood.sad, `Oh dear.`],
        execute(() => {
            if (!hasPaper(player)) {
                giveOrDrop(player, { itemId: gameId(itemKey), amount: 1 });
                player.sendMessage(line);
            }
        }),
        item => [itemKey, line, IN_BOX],
    ];
};
const hasPaper = (player: Player): boolean => owns(player, IOU) || owns(player, COMBINATION);

const greets = (player: Player, goesOn: (next: Next) => Function): DialogueTree => {
    const stage = stageOf(player);
    const hello = player => [Mood.happy, `Hello there.`];
    const hi = harold => [Mood.sad, `Hi.`];
    /**
     * UNVERIFIED (CB-106): that he leaves it at that once the quest is done, as recorded in 2025 (OSRS 3247 t228); Lost City has him offered an ale.
     */
    if (isDone(player)) {
        return [hello, hi];
    }
    switch (stage) {
        case Stage.askedEohric:
        case Stage.askedHarold:
            return [
                hello,
                stage === Stage.askedHarold ? harold => [Mood.angry, `What?`] : hi,
                options => [DUTY, knowsNoMore(player), DRINK, [leadTo(() => offersDrink(player, goesOn))]],
            ];
        case Stage.knowsHisWeakness:
            return [hello, harold => [Mood.angry, `What?`], ...offersDrink(player, goesOn)];
        case Stage.boughtHimAle:
        case Stage.hasIou:
        case Stage.hasCombination:
        case Stage.unlockedDoor:
            return [
                hello,
                haroldIsDrunk(player) ? harold => [Mood.sad, stage <= Stage.hasIou ? `'Ello matey!` : `*hic*`] : hi,
                ...(stage >= Stage.hasIou && !hasPaper(player) ? writesAnother(player) : chooses(player, goesOn)),
            ];
        default:
            return [];
    }
};

const drinks = async (player: Player, npc: Npc): Promise<boolean> => {
    if (!(await waitsThere(player, 0))) {
        return false;
    }
    npc.playAnimation(DRINKS_UP);
    return waitsThere(player, 2);
};

const HITS_THE_SPOT = `Arrh. That hit the spot!`;
const THANKS = [`Mmm... Asgarnian Ale.`, `*burp*`, HITS_THE_SPOT, `Thanks!`];

const hasAle = async (player: Player, npc: Npc): Promise<Next> => {
    if (!takeOne(player, ALE)) {
        return undefined;
    }
    goesFrom(player, Stage.knowsHisWeakness, Stage.boughtHimAle);
    player.sendMessage('You give Harold an Asgarnian Ale.');
    if (!(await dialogue([player], [item => [ALE, `You give Harold an Asgarnian Ale.`, LOW_IN_BOX]])) || !(await drinks(player, npc))) {
        return undefined;
    }
    const opensUp = stageOf(player) === Stage.boughtHimAle;
    const thanks = opensUp ? HITS_THE_SPOT : THANKS[randomBetween(0, THANKS.length - 1)];
    return speaks(player, npc, goesOn => [harold => [Mood.happy, thanks], ...(opensUp ? chooses(player, goesOn) : [])]);
};

const hasSpecial = async (player: Player, npc: Npc): Promise<Next> => {
    const special = BLURBERRY_SPECIALS.find(key => takeOne(player, key));
    if (!special) {
        return undefined;
    }
    getsHaroldDrunk(player);
    if (
        !(await dialogue([player], [item => [special, `You give Harold a Blurberry Special.`, LOW_IN_BOX]])) ||
        !(await drinks(player, npc))
    ) {
        return undefined;
    }
    npc.say('Wow!');
    if (!(await waitsThere(player, 2))) {
        return undefined;
    }
    npc.playGraphics(SEES_STARS);
    if (!(await waitsThere(player, 2))) {
        return undefined;
    }
    return speaks(player, npc, () => [harold => [Mood.drunk, `Now THAT hit the spot!`]]);
};

/** He is out of money: what he has left, and the rest on paper. */
const writesIou = async (player: Player, npc: Npc): Promise<Next> => {
    const drunk = haroldIsDrunk(player);
    const mood = drunk ? Mood.drunk : Mood.sad;
    const some = 'Harold has given you some of your winnings!';
    const paper = 'Harold has given you an IOU scribbled on some paper.';
    return speaks(player, npc, () => [
        harold => [mood, drunk ? `Um...not enough money.` : `Oh dear, I seem to have run out of money!`],
        ...(haroldsMoney(player) > 0
            ? [
                  execute(() => {
                      giveOrDrop(player, { itemId: gameId(COINS), amount: haroldsMoney(player) });
                      setHaroldsMoney(player, 0);
                      player.sendMessage(some);
                  }),
                  harold => [mood, drunk ? `Heresh shome of it.` : `Here's what I have.`],
                  item => [HEAP, some, IN_BOX],
              ]
            : []),
        harold => [mood, drunk ? `I owe you the resht!` : `I'll write you out an IOU for the rest.`],
        execute(() => {
            if (stageOf(player) === Stage.boughtHimAle) {
                goesFrom(player, Stage.boughtHimAle, Stage.hasIou);
                giveOrDrop(player, { itemId: gameId(IOU), amount: 1 });
                player.sendMessage(paper);
            }
        }),
        item => [IOU, paper, IN_BOX],
    ]);
};

const CANNOT_COUNT = 'Harold is so drunk he can hardly see, let alone count!';
const DRUNK_AT_DICE = [
    `*hic*`,
    `I didn't know you could ushe four dishe. Oh well.`,
    `Shixteen! How am I shupposhed to beat that!`,
    `I sheemed to have rolled a one.`,
];

const afterTheGame = async (player: Player, npc: Npc, outcome: Outcome): Promise<Next> => {
    if (haroldOwes(player)) {
        return writesIou(player, npc);
    }
    return speaks(player, npc, () => {
        if (outcome === 'shortOfCoins') {
            return [harold => [Mood.angry, `Oi, you don't have enough money on you! Let's have another game.`]];
        }
        if (outcome === 'lost') {
            return [item => [HEAP, `You give Harold his winnings.`, IN_BOX]];
        }
        return [
            ...(haroldIsDrunk(player)
                ? [
                      harold => [Mood.drunk, DRUNK_AT_DICE[randomBetween(0, DRUNK_AT_DICE.length - 1)]],
                      execute(() => player.sendMessage(CANNOT_COUNT)),
                      text => CANNOT_COUNT,
                  ]
                : []),
            item => [HEAP, `Harold has given you your winnings!`, IN_BOX],
        ];
    });
};

const gambles = async (player: Player, npc: Npc): Promise<Next> => {
    const drunk = haroldIsDrunk(player);
    const mood = drunk ? Mood.drunk : Mood.sad;
    if (stageOf(player) >= Stage.hasIou) {
        return speaks(player, npc, () =>
            drunk
                ? [harold => [mood, `I'm shure I had money, not anymore!`]]
                : [harold => [mood, `I've run out of money!`], harold => [mood, `Oh dear. I need beer.`]],
        );
    }
    let willPlay = false;
    await dialogue(
        [player, { npc, key: 'harold' }],
        [
            ...(drunk
                ? [harold => [mood, `Shure!`], harold => [mood, `Place your betsh pleashe!`], harold => [mood, `*giggle*`]]
                : [harold => [Mood.happy, `Good. Good. I have some dice. How much do you want to offer?`]]),
            execute(() => (willPlay = true)),
        ],
    );
    if (!willPlay || !(await waitsThere(player, 0))) {
        return undefined;
    }
    const stake = await askNumber(player);
    if (stake === null || !(await waitsThere(player, 0))) {
        return undefined;
    }
    if (stake > MOST) {
        return speaks(player, npc, () => [
            drunk
                ? harold => [mood, `Eashy tiger! Max bet ish 1000 coinsh.`]
                : harold => [Mood.shock, `Woah! Do you think I'm made of money? Max bet is 1000 gold.`],
        ]);
    }
    if (stake <= 0) {
        player.sendMessage('You have to offer some money.');
        return undefined;
    }
    if (!carries(player, COINS, stake)) {
        player.sendMessage('You do not have that much money!');
        return undefined;
    }
    let sitsDown = false;
    await dialogue(
        [player, { npc, key: 'harold' }],
        [
            ...(drunk
                ? [harold => [mood, `Right...er...here goes...`]]
                : [
                      harold => [Mood.happy, `OK. I'll roll first!`],
                      harold => [
                          Mood.neutral,
                          `Don't forget that once I start my roll you can't back out of the bet! If you do you lose your stake!`,
                      ],
                  ]),
            execute(() => (sitsDown = true)),
        ],
    );
    return sitsDown ? afterTheGame(player, npc, await plays(player, stake)) : undefined;
};

const goesOnWith = async (player: Player, npc: Npc, first: Next): Promise<void> => {
    let next = first;
    while (next && player.inWorld) {
        next = next === 'gamble' ? await gambles(player, npc) : next === 'ale' ? await hasAle(player, npc) : await hasSpecial(player, npc);
    }
};

export const talkToHarold: npcInteractionActionHandler = async ({ player, npc }) => {
    await goesOnWith(player, npc, await speaks(player, npc, goesOn => greets(player, goesOn)));
};

export const offersHaroldADrink: itemOnNpcActionHandler = async ({ player, npc }) => {
    // Whoever has only now heard what he likes says hello first, by this way too
    const talk = stageOf(player) === Stage.knowsHisWeakness ? greets : offersDrink;
    await goesOnWith(player, npc, await speaks(player, npc, goesOn => talk(player, goesOn)));
};
