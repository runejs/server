import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { TALK_OF_HATS } from './hats';
import { NOT_BEGUN } from './rantz-first';
import { QUEST_ID, Stage, WISHES, goesFrom, isDone, owns, stageOf, stateOf, update } from './stages';
import { ARROW, ARROWS_SHOWN, BOW, COOKED, RAW, SEASONED, TOAD, blue } from './words';

/** Rantz the ogre, from the first arrow to the last bone: rantz.rs2. The faces are Lost City's, which takes them from Old School. */
const carries = (player: Player, key: string): number => player.inventory.amount(gameId(key));
const takesOne = (player: Player, key: string): boolean => player.removeFirstItem(gameId(key)) !== -1;

// --- The bow, lost ---

const PRICE = [500, 549] as const;
const sellsBow = (player: Player): DialogueTree => {
    const price = randomBetween(...PRICE);
    return [
        player => [Mood.neutral, `Hey, Rantz, I've lost the 'stabbie chucker', do you have another one please?`],
        rantz => [Mood.neutral, `Mee's has, but is not for freeness, dis one cost ${price} of da gold coinses. Does you wants it?`],
        options => [
            `Yes, I'll buy the bow.`,
            [player => [Mood.neutral, `Yes, I'll buy the bow.`], leadTo(() => paysFor(player, price))],
            'No thanks...',
            [player => [Mood.neutral, `No thanks...`]],
        ],
    ];
};
const paysFor = (player: Player, price: number): DialogueTree => {
    if (carries(player, 'rs:coins') < price) {
        return [rantz => [Mood.neutral, `Hey you don't got da coins... come back when you have.`]];
    }
    return [
        execute(() => {
            takeItems(player, gameId('rs:coins'), price);
            giveOrDrop(player, { itemId: gameId(BOW), amount: 1 });
        }),
        items => [BOW, 'rs:coins', `You hand over the coins, and Rantz hands over the bow.`],
        player => [Mood.neutral, `Thanks.`],
    ];
};
const hasLostBow = (player: Player): boolean => stageOf(player) >= Stage.hasBow && !owns(player, BOW);

// --- His arrows ---

const HOW_AGAIN = `How do I make the 'stabbers' again?`;
const FOR_YOU = `Ok, I'll make the 'stabbers' for you.`;
const NO_ARROWS_CHOICE: DialogueTree = [
    options => [
        HOW_AGAIN,
        [
            player => [Mood.neutral, HOW_AGAIN],
            rantz => [
                Mood.neutral,
                `Grrr creature... you's no good stabber maker! You's make da stabbie bit from da dog bones, and get da sticksies from da Achey tree... simple see? Oh and da flufsies from da flappers as well!`,
            ],
            player => [Mood.quiz, `Oh, so I need logs from the achey tree, bones from a canine... and feathers?`],
            rantz => [Mood.happy, `Is just what Rantz sayed!\n${blue('The hulking ogre nods excitedly.')}`],
        ],
        FOR_YOU,
        [player => [Mood.neutral, FOR_YOU], rantz => [Mood.neutral, `Good creature, quickly, hurry bring da stabbers!`]],
    ],
];
const WANTS = 6;

const offersArrows = (player: Player): DialogueTree => [
    player => [Mood.angry, `Well, yes actually, as you asked so nicely. Here you go! Here's your 'stabbers'.`],
    leadTo(() => {
        // Whose they are comes before how many
        if (!stateOf(player).hasMadeArrows) {
            return [
                rantz => [
                    Mood.angry,
                    `Hey, 'dee'se stabbers no good! Did you make dem you's self? YOU go make dem arrows for ME creature!`,
                ],
            ];
        }
        if (carries(player, ARROW) < WANTS) {
            return [
                rantz => [
                    Mood.neutral,
                    `Dat's not enough, me's an good shot, but need some for practice. Bring more than fingers on hand...`,
                ],
            ];
        }
        return takesArrows(player);
    }),
];
const takesArrows = (player: Player): DialogueTree => [
    execute(() => {
        if (goesFrom(player, Stage.started, Stage.gaveArrows)) {
            takeItems(player, gameId(ARROW), WANTS);
        }
    }),
    item => [ARROWS_SHOWN, `Rantz takes six ogre arrows off you.`],
    rantz => [Mood.happy, `Ahh, der creature has dem... goodly, goodly. Now us can stick der chompy bird...`],
    rantz => [
        Mood.sad,
        `But da chompy not coming without da fatsy toadies... Godda get der fatsy toadies to get da chompys. Den we put it over de're and sneaky, sneaky stick da chompy.`,
    ],
    leadTo(asksAboutToads),
];
const wantsArrows = (player: Player): DialogueTree => [
    rantz => [Mood.neutral, `Hey you creature... Have you made me da stabbers? I wanna stick da chompy?`],
    ...(carries(player, ARROW)
        ? offersArrows(player)
        : ([
              player => [Mood.neutral, `Er not exactly?`],
              rantz => [
                  Mood.angry,
                  `You do stabbers quick quick! Or Rantz make stabbers for Rantz and then practice for chompy sticking on creature!`,
              ],
              ...NO_ARROWS_CHOICE,
          ] as DialogueTree)),
];

// --- His toads ---

const Q = {
    come: 'How do we make the chompys come?',
    what: `What are 'fatsy toadies'?`,
    where: `Where do we put the 'fatsy toadies'?`,
    sneaky: `What do you mean 'sneaky..sneaky, stick da chompy?'`,
    thanks: 'Ok, thanks.',
} as const;
/** The first of the five is the one that lets the player at the children's chest. */
function asksAboutToads(player: Player): DialogueTree {
    const again = leadTo(asksAboutToads);
    return [
        options => [
            Q.come,
            [
                player => [Mood.neutral, Q.come],
                rantz => [
                    Mood.neutral,
                    `Chompys love da fatsy toadies. Toadies get big on der swamp gas and der chompys are licking der lips for em as me is licking lips for da chompy. Da chompys don't like da smaller toadies from nearby swampy.`,
                ],
                execute(() => goesFrom(player, Stage.gaveArrows, Stage.heardOfToads)),
                rantz => [
                    Mood.happy,
                    `Dey's fussie eaters just like Rantz. Fycie an' Bugs play with toadies and blower dey's all times making fatsy toadies.`,
                ],
                again,
            ],
            Q.what,
            [
                player => [Mood.neutral, Q.what],
                rantz => [
                    Mood.neutral,
                    `Fatsy toadies are da chompy burds bestest yumms. But da toadies here are too small for da chompy. You've godda make da toadies big and round!`,
                ],
                again,
            ],
            Q.where,
            [
                player => [Mood.neutral, Q.where],
                rantz => [Mood.angry, `Over der!`],
                text => `The ogre points to a small clearing to da south.`,
                rantz => [Mood.angry, `Ok creature? You got dat? Over dere by der no tree's place.`],
                again,
            ],
            Q.sneaky,
            [
                player => [Mood.neutral, Q.sneaky],
                rantz => [
                    Mood.quiz,
                    `Duh! You creature is a bit stoopid yes? Us needs to sneaky, sneaky and stick da chompy! Den we can eat da chompy!`,
                ],
                again,
            ],
            Q.thanks,
            [player => [Mood.neutral, Q.thanks]],
        ],
    ];
}

const wantsToad = (player: Player): DialogueTree => [
    rantz => [Mood.quiz, `Hey you creature, you still here?`],
    rantz => [
        Mood.quiz,
        `Da chompy still not coming! We need da fatsy toady to get da chompy, do you got it? Do you got da fatsy toady? Then we can sneaky, sneaky stick da chompy.`,
    ],
    leadTo(() =>
        carries(player, TOAD)
            ? [player => [Mood.neutral, `Yes, I have a 'fatsy toady' for you, here look!`], ...showsToad(player)]
            : [
                  player => [Mood.angry, `No I haven't got the 'fatsy toady' yet!`],
                  rantz => [Mood.sad, `Dat's a pidy... but maybe Rantz can help da creature?`],
                  leadTo(asksAboutToads),
              ],
    ),
];
const showsToad = (player: Player): DialogueTree => [
    execute(() => goesFrom(player, [Stage.gaveArrows, Stage.heardOfToads, Stage.movedRock], Stage.knowsClearing)),
    item => [TOAD, `You show the bloated toad to Rantz. He nods with approval.`],
    rantz => [Mood.neutral, `Dat's a good fatsy toady, now we's need to put it for da chompy to come.`],
    ...pointsItOut(player),
];

/** Where he would have it, and from where one is shown: cam_lookat, cam_moveto and hint_coord. */
const CLEARING = new Position(2636, 2966, 0);
const SEEN_FROM = new Position(2639, 2956, 0);
const pointsItOut = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Where should I put the 'fatsy toadies'?`],
    execute(() => {
        const { outgoingPackets } = player;
        outgoingPackets.turnCameraTowards(CLEARING, 25, 7, 7);
        outgoingPackets.snapCameraTo(SEEN_FROM, 900, 2, 2);
        outgoingPackets.showHintIcon(2, CLEARING);
    }),
    rantz => [Mood.neutral, `Over 'dere creature, put da toadies over der!\n${blue('The ogre points to a clearing to the south.')}`],
];

const BAIT_IS_LAID: DialogueTree = [
    player => [Mood.neutral, `There you go, I've placed the bait.`],
    rantz => [Mood.happy, `Goodz, me now waits for da chompy! It shouldn't be long now. Sneaky... sneaky...`],
    player => [Mood.neutral, `Yes, I know... stick da chompy!`],
    rantz => [Mood.neutral, `Hey, you's creature, is da fatsy toady still dere? Go get more fatsy toadies if dey all gone!`],
    player => [Mood.angry, `What? I have to get more bait if there's none there? Does this Chompy Bird even exist I wonder?`],
];

// --- The bow, lent ---

const KEEP_TRYING = `Oh, keep trying then... you might hit one through pure luck.`;
const HAVE_A_GO = `Come on, let me have a go...`;
const QUITE_STRONG = `I'm actually quite strong... please let me try.`;
const SUIT_YOURSELF = `Oh suit yourself, you'll just have to go hungry.`;
const keepsMissing = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hey there, you keep missing the chompy bird.`],
    rantz => [Mood.angry, `I knows, I keeps missing... because your stabbers are\nworserer at flying than a dead dog.`],
    options => [
        KEEP_TRYING,
        [player => [Mood.angry, KEEP_TRYING], rantz => [Mood.angry, `Grrrr... You lookin' like a chompy!`]],
        HAVE_A_GO,
        [
            player => [Mood.angry, HAVE_A_GO],
            rantz => [Mood.angry, `No, is Rantz stabby thrower... you too weedy...`],
            options => [
                QUITE_STRONG,
                [
                    player => [Mood.sad, QUITE_STRONG],
                    rantz => [
                        Mood.angry,
                        `Oh, ok...I lend you other stabby thrower... but creature don't better cry when it hurts itself.`,
                    ],
                    execute(() => {
                        if (goesFrom(player, Stage.rantzHasMissed, Stage.hasBow)) {
                            giveOrDrop(player, { itemId: gameId(BOW), amount: 1 });
                        }
                    }),
                    item => [BOW, `Rantz hands over an ogre bow. It's huge! You can\nbarely drawn back the string!`],
                ],
                SUIT_YOURSELF,
                [player => [Mood.angry, SUIT_YOURSELF], rantz => [Mood.happy, `Or I eat you instead!`]],
            ],
        ],
    ],
];

// --- The bird, shown and cooked ---

const showsBird = (player: Player): DialogueTree => {
    if (stageOf(player) < Stage.hasShotOne) {
        return [
            item => [RAW, `You show Rantz the freshly plucked chompy carcass.`],
            rantz => [
                Mood.angry,
                `Dat's a rotten chompy, did you shoot that creature? Is stinking bad, I's thinks it's too old. Go shoot your own chompy bird.`,
            ],
        ];
    }
    return [
        item => [RAW, `You show Rantz the freshly plucked chompy carcass.`],
        rantz => [Mood.angry, `Dat's a great chompy, you musta got a lucky shot wiv\nda stabbie chucker.`],
        execute(() => {
            if (goesFrom(player, Stage.hasShotOne, Stage.isToCook)) {
                update(player, { wishes: { ...stateOf(player).wishes, rantz: WISHES.rantz[randomBetween(0, 1)] } });
            }
        }),
        leadTo(tellsHisWish),
    ];
};
/** The full stop after the onion, and none after the potato, are the game's. */
const AS_HE_SAYS_IT = { potato: 'Potato', onion: 'Onion.' } as const;
const tellsHisWish = (player: Player): DialogueTree => [
    rantz => [
        Mood.angry,
        `Okay's now you's needs to cook da chompy! Slurp!\nYou's can cook it's over der!\n${blue('Rantz points to a nearby spit roast.')}`,
    ],
    rantz => [
        Mood.angry,
        `But's we's particular about our chompy yumms. Me's\nwants ${AS_HE_SAYS_IT[stateOf(player).wishes?.rantz ?? 'potato']} wiv mine! Fycie and Bugs want\nsomething wiv der's as well, go and ask 'em wat dey\nwant.`,
    ],
    player => [Mood.angry, `What! Now I've got the chompy bird, you expect me to\ncook it as well?`],
    rantz => [Mood.angry, `Yep, da spit's over der! Last time Rantz did yummies,\ngot very bad, did bad things to food... and belly.`],
    player => [Mood.angry, `HUH!`],
];
const wantsBird = (player: Player): DialogueTree => [
    rantz => [Mood.angry, `Hey You! Got da chompy yet?`],
    ...(carries(player, RAW)
        ? ([player => [Mood.neutral, `Yep, here's your chompy Bird!`], leadTo(showsBird)] as DialogueTree)
        : ([player => [Mood.neutral, `Not yet!`], rantz => [Mood.angry, `Well hurry up and get some, we is hungry!`]] as DialogueTree)),
];

/** Whoever has handed it over has done the quest, whatever becomes of the boxes after it. */
const wantsItCooked = (player: Player, eats: () => void): DialogueTree => [
    rantz => [
        Mood.angry,
        `Hey creature, did you's get da cooked chompy yet?\nI smelled something cooking and it mades me 'ungry.\nHand over da chompy if ya know what's good for ya.`,
    ],
    leadTo(() =>
        carries(player, SEASONED)
            ? [
                  player => [Mood.angry, `Yes, here you go, here's your cooked chompy bird.`],
                  item => [SEASONED, `You hand over the cooked chompy bird to Rantz.`],
                  execute(eats),
                  rantz => [Mood.happy, `Hey hey! We got da delicious chompy bird - yay!\nThis looks really tasty as well!`],
                  rantz => [
                      Mood.happy,
                      `Tank's very much for da chompy...\nFycie an Bugs like very much da chompy yumms!\n<col=0000ff>~ The family of ogres sit down together ~\n<col=0000ff>~ and enjoy your well cooked chompy bird ~`,
                  ],
                  player => [Mood.laugh, `It's my pleasure!`],
              ]
            : [
                  player => [Mood.neutral, `Well, erm, I don't have one at the moment.`],
                  rantz => [Mood.angry, `Well, 'urry up... else you's creature is looking tasty to me soon!`],
              ],
    ),
];

const answerTo = (player: Player, eats: () => void): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        return TALK_OF_HATS(player);
    }
    if (stage < Stage.started) {
        return NOT_BEGUN;
    }
    if (stage < Stage.gaveArrows) {
        return wantsArrows(player);
    }
    if (stage < Stage.knowsClearing) {
        return wantsToad(player);
    }
    if (stage < Stage.laidToad) {
        return pointsItOut(player);
    }
    if (stage < Stage.rantzHasMissed) {
        return BAIT_IS_LAID;
    }
    if (stage < Stage.hasBow) {
        return keepsMissing(player);
    }
    if (stage < Stage.isToCook) {
        return wantsBird(player);
    }
    return stage < Stage.hasCooked ? tellsHisWish(player) : wantsItCooked(player, eats);
};

/** A talk of his: the camera comes back when it is over, however it ends, and a bird once eaten is paid for. */
export const talksWith = async (player: Player, rantz: Npc, tree: (eats: () => void) => DialogueTree): Promise<boolean> => {
    let pays = (): void => {};
    const eats = (): void => {
        if (stageOf(player) === Stage.hasCooked && takesOne(player, SEASONED)) {
            pays = evenIfTheyLeave(player, () => player.setQuestProgress(QUEST_ID, 'complete'));
        }
    };
    try {
        return await dialogue([player, { npc: rantz, key: 'rantz' }], tree(eats));
    } finally {
        player.outgoingPackets.resetCamera();
        pays();
    }
};

export const talkToRantz = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (hasLostBow(player) && !(await talksWith(player, npc, () => sellsBow(player)))) {
        return;
    }
    await talksWith(player, npc, eats => answerTo(player, eats));
};
/** By the spit, when he smells what is on it. */
export const handsBirdOver = (player: Player, rantz: Npc): Promise<boolean> =>
    talksWith(player, rantz, eats => wantsItCooked(player, eats));
export const isCaughtAtSpit = (player: Player, rantz: Npc): Promise<boolean> =>
    talksWith(player, rantz, () => [
        ...(stageOf(player) === Stage.hasShotOne
            ? ([rantz => [Mood.quiz, `Hey, what' you's doin?`], leadTo(showsBird)] as DialogueTree)
            : ([rantz => [Mood.angry, `Hey, you..leave dat alone! You need to get da chompy before use dat.`]] as DialogueTree)),
    ]);

// --- What is held out to him ---

const shown = (player: Player, key: string): DialogueTree | undefined => {
    const stage = stageOf(player);
    switch (key) {
        case RAW:
            if (stage < Stage.hasShotOne) {
                return [
                    rantz => [Mood.angry, `Erk! Da's a yukky chompy, I's wants a yummie chompy!`],
                    // Lost City asks for the arrows again at every stage, and takes them; here only of who owes them
                    ...(stage === Stage.started ? wantsArrows(player) : []),
                ];
            }
            if (stage === Stage.hasShotOne) {
                return showsBird(player);
            }
            return stage === Stage.isToCook
                ? [item => [RAW, `You show Rantz the freshly plucked chompy carcass.`], ...tellsHisWish(player)]
                : [rantz => [Mood.neutral, `Erk! You's creature can cook da chompy on da spit! Rantz not do it for you!`]];
        case COOKED:
            return [
                item => [COOKED, `You offer Rantz the cooked chompy Bird.`],
                rantz => [Mood.happy, `Erm.. Da's very kindly of you creature!`],
                execute(() => takesOne(player, COOKED)),
            ];
        case ARROW:
            return [item => [ARROWS_SHOWN, `You show Rantz the ogre arrow.`], leadTo(ofArrow)];
        case TOAD:
            return stage >= Stage.knowsClearing
                ? [
                      item => [TOAD, `You show the bloated toad to Rantz.`],
                      rantz => [Mood.neutral, `Hey creature got da fatsy toady Is you's gonna stick da chompy?`],
                  ]
                : showsToad(player);
        case BOW:
            return [rantz => [Mood.neutral, `Yeah, it's a goodly stabbie chucker, but you's is too weedy to use it like Rantz.`]];
        default:
            return undefined;
    }
};
/** Of who owes him arrows they are taken. Lost City's script takes six again later on, and sets the quest back to where he had them. */
const ofArrow = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        return [rantz => [Mood.angry, `Don't creature threaten Rantz with pointy stabbers!`]];
    }
    if (stage === Stage.gaveArrows) {
        return [rantz => [Mood.neutral, `Creature already given Rantz stabbers, Dey's worser at flying dan a dead dog.`]];
    }
    return [
        rantz => [Mood.neutral, `Hey you creature..you made da stabbers\nDat's good creature!`],
        ...(stage !== Stage.started
            ? []
            : stateOf(player).hasMadeArrows
              ? offersArrows(player)
              : ([
                    rantz => [
                        Mood.angry,
                        `Hey, deese stabbers no good... did you make dem you's self? You go make dem stabbers for me creature! Don't get old ones or from other creatures.`,
                    ],
                    ...NO_ARROWS_CHOICE,
                ] as DialogueTree)),
    ];
};

export const holdsOut = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    if (item.itemId === gameId(SEASONED)) {
        await talksWith(player, npc, eats => [
            item => [SEASONED, `You show the seasoned chompy to Rantz.`],
            ...(stageOf(player) === Stage.hasCooked
                ? wantsItCooked(player, eats)
                : ([rantz => [Mood.neutral, `Erhhhh! Dat doesn't look like somfin I'd wanna eat. Wher'dya find it?`]] as DialogueTree)),
        ]);
        return;
    }
    const key = [RAW, COOKED, ARROW, TOAD, BOW].find(each => gameId(each) === item.itemId);
    const tree = key && shown(player, key);
    if (tree) {
        await talksWith(player, npc, () => tree);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};
