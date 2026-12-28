import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { healStat } from '@plugins/combat/core/effects';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { CHICKENS, FAKE_MAN, GRAIN, Item, PARROT, Stage, comesTo, hasOne, isUnderWay, notes, notesOf, stageOf } from './stages';

/** Eadgar at home, his plan and his stew: quest_eadgar.rs2 and troll_eadgar.rs2. In his cell he is Troll Stronghold's. */

/** Recorded word for word (OSRS 739 t50, t370, t832). */
const WELCOMES = [
    `Welcome to Mad Eadgar's! Happiness in a bowl!`,
    `Welcome to Mad Eadgar's! You'll never want to leave!`,
    `Welcome to Mad Eadgar's! We don't serve trolls!`,
    `Welcome to Mad Eadgar's! Serving all day, every day!`,
];
const NO_THANKS = `No thanks, Eadgar.`;
const SO_CLOSE = `Why do you live so close to the trolls?`;
const TO_OFFER = `What do you have to offer?`;
const LOOK = `How are we going to make it look like a human?`;
const SOUND = `How are we going to make it sound like a human?`;
const SMELL = `How are we going to make it smell like a human?`;
const TASTE = `How are we going to make it taste like a human?`;
const FIND_GOUTWEED = `I need to find some goutweed.`;
const WHERES_THE_ZOO = `Where's the zoo?`;
const BE_RIGHT_BACK = `Okay, I'll be right back.`;
const SOME_STEW = `I'd like some mountain goat stew, please.`;

const SCARECROW = `We'll just make a scarecrow. We'll need logs, and 10 sheaves of wheat for stuffing.`;
const PARROT_IS_FOR = `That's what the parrot's for, of course.`;
const HIDE_IT = `You should hide it for a while somewhere it can pick up some more appropriate catchphrases.`;
const DIRTY_CLOTHES = `Well, we'll need to dress it up anyway; if we use dirty clothes it'll smell human to the trolls.`;
const FEW_CLOTHES = `I'm a man of few clothes myself, so you might want to ask old Sanfew about that one.`;
const LIKE_CHICKEN = `That's easy, we'll just stuff it with a few chickens. Everything tastes like chicken! Five raw chickens should be enough`;

/** Any log of the time, the commonest first (Lost City: Old School takes maple and not redwood). */
const LOGS = ['rs:logs', 'rs:achey_logs', 'rs:oak_logs', 'rs:willow_logs', 'rs:maple_logs', 'rs:yew_logs', 'rs:magic_logs'];

const chickensCalled = (amount: number): string =>
    amount === 0 ? 'no chickens' : amount === 1 ? 'one chicken' : `${NUMBERS[amount]} chickens`;
const grainCalled = (amount: number): string =>
    amount === 0 ? 'no grain' : amount === 1 ? 'one bundle of grain' : `${NUMBERS[amount]} bundles of grain`;
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const listed = (logs: boolean, chickens: number, grain: number, robe: boolean): string =>
    `${logs ? 'the logs' : 'no logs'}, ${chickensCalled(chickens)}, ${grainCalled(grain)} and ${robe ? 'the dirty clothes' : 'no dirty clothes'}`;

const takesUpTo = (player: Player, item: string, most: number): number => {
    let taken = 0;
    while (taken < most && takeOne(player, item)) {
        taken++;
    }
    return taken;
};

/** Takes what is still wanted of what they carry, and says what that was; so that it is noted in the moment it is gone. */
const handsOver = (player: Player): string => {
    const { gaveLogs, gaveRobe, chickens = 0, grain = 0 } = notesOf(player);
    const logs = !gaveLogs && LOGS.some(kind => takeOne(player, kind));
    const robe = !gaveRobe && takeOne(player, Item.robe);
    const chickensNow = takesUpTo(player, 'rs:raw_chicken', CHICKENS - chickens);
    const grainNow = takesUpTo(player, 'rs:grain', GRAIN - grain);
    notes(player, {
        gaveLogs: gaveLogs || logs,
        gaveRobe: gaveRobe || robe,
        chickens: chickens + chickensNow,
        grain: grain + grainNow,
    });
    // RuneScape's transcript; Lost City met it there with an empty pack
    return logs || robe || chickensNow || grainNow ? `I have ${listed(logs, chickensNow, grainNow, robe)}.` : `I don't have anything.`;
};

const isEverythingThere = (player: Player): boolean => {
    const { gaveLogs, gaveRobe, chickens = 0, grain = 0 } = notesOf(player);
    return !!gaveLogs && !!gaveRobe && chickens >= CHICKENS && grain >= GRAIN;
};

const hasGoutweedBusiness = (player: Player): boolean => stageOf(player) > Stage.started && isUnderWay(player);

type Label =
    | 'greeting'
    | 'menu'
    | 'anythingElse'
    | 'soClose'
    | 'offer'
    | 'noThanks'
    | 'goutweed'
    | 'planBegins'
    | 'parrotYet'
    | 'rightBack'
    | 'whatWithParrot'
    | 'questions'
    | 'things'
    | 'howToPrepare';

const EATS = { animation: 829, sound: 'rs:sound/eat' };
/** UNVERIFIED (CB-115): twenty, Lost City's alone. A film or a recording of it eaten hurt would show it. */
const STEW_HEALS = 20;

/** For logs, a bowl of it there and then: the ticks, the movement and both lines as recorded (OSRS 739 t849 to t852). */
const eatsStew = async (player: Player): Promise<void> => {
    player.sendMessage('You get a bowl of mountain goat stew.');
    player.playAnimation(EATS.animation);
    player.playSound(EATS.sound);
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.sendMessage('You eat the mountain goat stew.');
    if (player.skills.getLevel('hitpoints') < player.skills.hitpoints.levelForExp) {
        player.sendMessage('It heals some health.');
        healStat(player, 'hitpoints', STEW_HEALS, 0);
    }
};

/** What Eadgar says first, by how far they are. */
const opening = (player: Player, goTo: GoTo<Label>): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.metEadgar:
            return [
                eadgar => [Mood.neutral, `Oh, it's you. Have you talked to the troll cook yet?`],
                player => [Mood.neutral, `Not yet.`],
                eadgar => [Mood.neutral, `Well, you should do that then.`],
                goTo('anythingElse'),
            ];
        case Stage.metBurntmeat:
            return [goTo('goutweed')];
        case Stage.metBoth:
            return [goTo('planBegins')];
        case Stage.needsParrot:
            return [eadgar => [Mood.neutral, `Oh, it's you. Have you got me a parrot yet?`], goTo('parrotYet')];
        case Stage.knowsThePlan:
            return hasOne(player, Item.parrot) ? [goTo('whatWithParrot')] : [...givesParrotBack(player), goTo('whatWithParrot')];
        case Stage.hidParrot:
            return [
                player => [Mood.happy, `I hid the parrot under the rack in the troll prison.`],
                execute(() => comesTo(player, Stage.bringsThings)),
                eadgar => [Mood.happy, `Good work. How about those other items?`],
                goTo('things'),
            ];
        case Stage.bringsThings:
            return [eadgar => [Mood.neutral, `How are you getting on?`], goTo('things')];
        case Stage.needsPotion:
            return player.inventory.has(Item.potion)
                ? [
                      player => [Mood.happy, `I've got the troll truth potion.`],
                      execute(() => {
                          if (stageOf(player) === Stage.needsPotion && takeOne(player, Item.potion)) {
                              comesTo(player, Stage.needsParrotBack);
                          }
                      }),
                      // "hand it here": RuneScape's still, and Old School's on a film of 2014 (Lost City's note); today it is "thank you"
                      eadgar => [
                          Mood.happy,
                          `Excellent, hand it here. Now just go fetch that poor parrot back, it's probably had enough by now.`,
                      ],
                  ]
                : [
                      player => [Mood.quiz, `How do I make the troll truth potion again?`],
                      eadgar => [
                          Mood.neutral,
                          `Troll Thistle grows around this mountain. If properly prepared, it can be made into a sort of Troll truth potion.`,
                      ],
                      goTo('howToPrepare'),
                  ];
        case Stage.needsParrotBack:
            return [
                eadgar => [Mood.quiz, `Did you get that parrot back?`],
                player => [Mood.neutral, `Not yet.`],
                eadgar => [Mood.neutral, `Hurry up then.`],
            ];
        case Stage.hasParrotBack:
            return [...makesFakeMan(player), goTo('menu')];
        case Stage.hasFakeMan:
            return [...asksAfterFakeMan(player), goTo('anythingElse')];
        default:
            return [
                eadgar => [Mood.quiz, `Well? Did the plan work?`],
                // From when Burntmeat has his human, as in RuneScape; in Old School once the storeroom is open (Lost City's note)
                player => [Mood.happy, `Yes! I can get into the storeroom now.`],
                eadgar => [Mood.happy, `Glad to hear it!`],
                goTo('anythingElse'),
            ];
    }
};

const LOST_IT: DialogueTree = [
    eadgar => [Mood.quiz, `Oh, it's you. You didn't lose your parrot did you? One flew over here and I managed to capture it.`],
    player => [Mood.idle, `...`],
];
const givesParrotBack = (player: Player): DialogueTree => [
    ...LOST_IT,
    ...(player.inventory.hasSpace()
        ? [
              execute(() => {
                  if (stageOf(player) === Stage.knowsThePlan && !hasOne(player, Item.parrot)) {
                      player.giveItem({ itemId: gameId(Item.parrot), amount: 1 });
                  }
              }),
              eadgar => [Mood.quiz, `That's what I thought. Have it back.`],
          ]
        : [eadgar => [Mood.quiz, `That's what I thought. Clear some space and take it back.`]]),
];

/** The parrot goes and the man comes in one, so that whoever is gone in the middle has the one or the other. */
const changesParrotForMan = (player: Player): void => {
    if (stageOf(player) === Stage.hasParrotBack) {
        takeOne(player, Item.parrot);
        comesTo(player, Stage.hasFakeMan);
        giveOrDrop(player, { itemId: gameId(Item.fakeMan), amount: 1 });
    }
};
const makesFakeMan = (player: Player): DialogueTree => [
    ...(player.inventory.has(Item.parrot)
        ? [
              player => [Mood.happy, `I've brought the parrot.`],
              execute(() => changesParrotForMan(player)),
              eadgar => [Mood.happy, `Hand it here...there we go! Can you tell this isn't a bona fide human being? I sure can't!`],
          ]
        : [
              ...LOST_IT,
              eadgar => [Mood.quiz, `That's what I thought.`],
              execute(() => changesParrotForMan(player)),
              eadgar => [Mood.happy, `Just give me a moment...there we go! Can you tell this isn't a bona fide human being? I sure can't!`],
          ]),
    // As on a picture of 2004 (runeweb.net, by Lost City's own note)
    fakeMan => [Mood.neutral, `What am I doing here? Ow! Where's the rest of the\nGuard? Agh! I won't tell you anything!`],
];

const asksAfterFakeMan = (player: Player): DialogueTree => [
    eadgar => [Mood.quiz, `Have you given the fake man to the troll cook yet?`],
    ...(player.inventory.has(Item.fakeMan)
        ? [player => [Mood.neutral, `Not yet.`], eadgar => [Mood.neutral, `Go on then, give it to the cook!`]]
        : [
              player => [Mood.sad, `No. I lost it.`],
              eadgar => [Mood.angry, `You bumbling imbecile!`],
              execute(() => {
                  if (stageOf(player) === Stage.hasFakeMan && !player.inventory.has(Item.fakeMan)) {
                      giveOrDrop(player, { itemId: gameId(Item.fakeMan), amount: 1 });
                  }
              }),
              eadgar => [Mood.angry, `Never mind, here's one I prepared earlier.`],
          ]),
];

const parts = (player: Player, eats: () => void): Parts<Label> => ({
    greeting: goTo =>
        hasGoutweedBusiness(player)
            ? opening(player, goTo)
            : [
                  player => [Mood.happy, `Hi!`],
                  eadgar => [Mood.happy, WELCOMES[randomBetween(0, WELCOMES.length - 1)]],
                  eadgar => [Mood.happy, `Would you care to sample our delicious home cooking?`],
                  goTo('menu'),
              ],
    menu: goTo => [
        options => [
            ...(stageOf(player) === Stage.started ? [FIND_GOUTWEED, [goTo('goutweed')]] : []),
            SO_CLOSE,
            [goTo('soClose')],
            // His stew comes with this quest, by Jagex's own list (article 1760; CB-107)
            ...(stageOf(player) === Stage.notStarted ? [] : [TO_OFFER, [goTo('offer')]]),
            NO_THANKS,
            [goTo('noThanks')],
        ],
    ],
    anythingElse: goTo => [eadgar => [Mood.neutral, `Anything else I can do for you?`], goTo('menu')],
    soClose: () => [
        player => [Mood.confused, `Why do you live so close to the trolls? Isn't it dangerous?`],
        eadgar => [
            Mood.happy,
            `Well, I suppose I do keep getting captured by the trolls and thrown in prison...But they always release me in the end, I'm far too old and skinny for their tastes.`,
        ],
        eadgar => [Mood.happy, `In any case, this is my home, and I'm not leaving it. And this area has the tastiest goats!`],
    ],
    offer: goTo => [
        player => [Mood.confused, TO_OFFER],
        eadgar => [
            Mood.happy,
            `The chef's recommendation for today is mountain goat stew. I'll give some stew in exchange for logs for my fire. They're hard to come by around here.`,
        ],
        options => [
            SOME_STEW,
            [
                player => [Mood.neutral, SOME_STEW],
                ...(LOGS.some(kind => player.inventory.has(kind))
                    ? [
                          execute(() => {
                              if (LOGS.some(kind => takeOne(player, kind))) {
                                  eats();
                              }
                          }),
                          eadgar => [Mood.happy, `Here you go! Enjoy!`],
                      ]
                    : [eadgar => [Mood.angry, `You don't have any logs! I may be mad, but I'm not stupid!`]]),
            ],
            NO_THANKS,
            [goTo('noThanks')],
        ],
    ],
    noThanks: () => [player => [Mood.neutral, NO_THANKS], eadgar => [Mood.happy, `Your loss!`]],
    goutweed: goTo => [
        player => [Mood.neutral, `I need to find some goutweed. Sanfew said you might be able to help.`],
        eadgar => [Mood.quiz, `Sanfew, you say? Ah, haven't seen him in a while...`],
        ...(stageOf(player) === Stage.metBurntmeat
            ? [goTo('planBegins')]
            : [
                  execute(() => comesTo(player, Stage.metEadgar)),
                  eadgar => [Mood.neutral, `Goutweed is used as an ingredient in troll cooking. You should ask one of their cooks.`],
              ]),
    ],
    planBegins: goTo => [
        player => [
            Mood.sad,
            `I talked to the troll cook but he wouldn't tell me anything, and now he wants me to find him some tasty human for his stew.`,
        ],
        eadgar => [Mood.sad, `Oh dear, that's no good. You can't just go hand over a human to those trolls...`],
        eadgar => [Mood.happy, `Aha! I have a plan!`],
        player => [Mood.happy, `Really?`],
        execute(() => comesTo(player, Stage.needsParrot)),
        eadgar => [Mood.happy, `Yes! It's bound to work. First of all, I will need a parrot!`],
        player => [Mood.confused, `A PARROT? Where am I going to find one of those?`],
        eadgar => [Mood.happy, `At the zoo, where else?`],
        goTo('anythingElse'),
    ],
    parrotYet: goTo =>
        player.inventory.has(Item.parrot)
            ? [
                  parrot => [Mood.parrot, `Raaawk! Polly wanna cracker!`],
                  player => [Mood.happy, `Here it is! Now are you going to explain your plan?`],
                  eadgar => [Mood.happy, `Yes, yes, of course. It's quite ingenious really!`],
                  // As on a picture of 2004 (runeweb.net, by Lost City's own note)
                  eadgar => [
                      Mood.neutral,
                      `What we need is something that looks like a human,\nsounds like a human, smells like a human and tastes\nlike a human.`,
                  ],
                  player => [Mood.quiz, LOOK],
                  eadgar => [Mood.neutral, SCARECROW],
                  player => [Mood.quiz, SOUND],
                  eadgar => [Mood.happy, PARROT_IS_FOR],
                  parrot => [Mood.parrot, `Who's a pretty boy then?`],
                  eadgar => [Mood.neutral, `Although the trolls might get suspicious if it doesn't say what they expect a human to say...`],
                  eadgar => [Mood.neutral, HIDE_IT],
                  player => [Mood.quiz, SMELL],
                  eadgar => [Mood.neutral, DIRTY_CLOTHES],
                  eadgar => [Mood.neutral, FEW_CLOTHES],
                  player => [Mood.quiz, `And how are we going to make it taste like a human?`],
                  execute(() => comesTo(player, Stage.knowsThePlan)),
                  eadgar => [Mood.happy, `${LIKE_CHICKEN}!`],
                  eadgar => [Mood.neutral, `That's the plan. Anything else I can do for you?`],
                  goTo('menu'),
              ]
            : [
                  player => [Mood.neutral, `I haven't been able to find one yet.`],
                  eadgar => [Mood.neutral, `Well, go see if the zoo have one.`],
                  options => [
                      WHERES_THE_ZOO,
                      [
                          player => [Mood.quiz, WHERES_THE_ZOO],
                          eadgar => [Mood.neutral, `It's in Ardougne, south west of here.`],
                          goTo('rightBack'),
                      ],
                      BE_RIGHT_BACK,
                      [goTo('rightBack')],
                  ],
              ],
    rightBack: goTo => [player => [Mood.neutral, BE_RIGHT_BACK], goTo('anythingElse')],
    whatWithParrot: goTo => [
        player => [Mood.quiz, `What should I do with this parrot?`],
        eadgar => [Mood.neutral, `I told you, put it somewhere it'll learn to say the sort of thing the trolls will expect it to say.`],
        eadgar => [Mood.neutral, `This is likely to be screaming. There's bound to be a good spot somewhere in the troll prison.`],
        goTo('questions'),
    ],
    questions: goTo => [
        eadgar => [Mood.quiz, `Anything else I can do for you?`],
        options => [
            LOOK,
            [player => [Mood.quiz, LOOK], eadgar => [Mood.neutral, SCARECROW], goTo('questions')],
            SOUND,
            [player => [Mood.quiz, SOUND], eadgar => [Mood.happy, PARROT_IS_FOR], eadgar => [Mood.neutral, HIDE_IT], goTo('questions')],
            SMELL,
            [
                player => [Mood.quiz, SMELL],
                eadgar => [Mood.neutral, DIRTY_CLOTHES],
                eadgar => [Mood.neutral, FEW_CLOTHES],
                goTo('questions'),
            ],
            TASTE,
            [player => [Mood.quiz, TASTE], eadgar => [Mood.happy, `${LIKE_CHICKEN}.`], goTo('questions')],
            'More',
            [goTo('menu')],
        ],
    ],
    things: goTo => {
        const brought = stageOf(player) === Stage.bringsThings ? handsOver(player) : `I don't have anything.`;
        if (!isEverythingThere(player)) {
            const { gaveLogs, gaveRobe, chickens = 0, grain = 0 } = notesOf(player);
            return [
                player => [Mood.neutral, brought],
                eadgar => [Mood.neutral, `You now need ${listed(!gaveLogs, CHICKENS - chickens, GRAIN - grain, !gaveRobe)}.`],
                goTo('anythingElse'),
            ];
        }
        return [
            player => [Mood.neutral, brought],
            eadgar => [Mood.neutral, `That's everything!`],
            eadgar => [Mood.happy, `Good, good, everything is almost finished.`],
            eadgar => [Mood.neutral, `Of course, we can't just give him the dummy and expect to get anything useful out of him.`],
            player => [Mood.neutral, `Oh?`],
            eadgar => [Mood.neutral, `No, of course not. We need to make sure he'll tell you what you need to know.`],
            player => [Mood.quiz, `And how do we do that?`],
            // As on a picture of 2004 (runeweb.net, by Lost City's own note)
            eadgar => [
                Mood.neutral,
                `I happen to know that the trolls are susceptible to a\ncertain kind of plant that grows around this mountain.\nI call it Troll Thistle. If properly prepared, it can\nbe made into a sort of Troll truth potion.`,
            ],
            goTo('howToPrepare'),
        ];
    },
    howToPrepare: goTo => [
        player => [Mood.quiz, `How do you prepare it?`],
        execute(() => comesTo(player, Stage.needsPotion)),
        eadgar => [Mood.neutral, `You'll have to dry it in a fire, then grind it and mix it into a potion with Ranarr weed.`],
        player => [Mood.neutral, `Okay, I'll be back with that soon.`],
        goTo('anythingElse'),
    ],
});

export const talkToEadgarAtHome: npcInteractionActionHandler = async ({ player, npc }) => {
    let ate = false;
    await converse(
        [player, { npc, key: 'eadgar' }, { npc, ...PARROT }, { npc, ...FAKE_MAN }],
        parts(player, () => {
            ate = true;
        }),
        'greeting',
    );
    // He has the logs: whoever walks off from his good wishes has the stew all the same
    if (ate && player.inWorld) {
        await eatsStew(player);
    }
};
