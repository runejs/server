import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { stepThrough, swingDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { takeExactly } from '@plugins/travel/fare';
import { BEDABIN_KEY, DART, DART_TIP, PINEAPPLE, PLANS, Stage, carries, isDone, owns, reaches, stageOf, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * Al Shabim of the Bedabin, and the guard of the tent with the anvil: al_shabim.rs2 and bedabin_nomad_guard.rs2, with what both games of today have.
 *
 * UNVERIFIED (MF-201 l): his words for whoever has lost the plans, and the guard's for whoever comes without them, which are Lost City's alone. A film
 * of either would settle it.
 */
export const SHABIM = 'rs:al_shabim';
export const TENT_GUARD = 'rs:bedabin_nomad_guard';
const FEATHERS = 'rs:feather';
export const FEATHERS_NEEDED = 10;
const DARTS = 6;

const gives = (player: Player, key: string) => execute(() => giveOrDrop(player, { itemId: gameId(key), amount: 1 }));

const whatPlace = (): DialogueTree => [
    player => [Mood.neutral, `What is this place?`],
    shabim => [
        Mood.neutral,
        `This is the home of the Bedabin. We're a peaceful tribe of desert dwellers. Some idiots call us 'Tenti's', a childish name borne of ignorance.`,
    ],
    shabim => [
        Mood.neutral,
        `We're renowned for surviving in the harshest desert climate. We also grow the 'Bedabin ambrosia.'... A pineapple of such delicious sumptiousness that it defies description.`,
    ],
    shabim => [Mood.neutral, `Take a look around our camp if you like!`],
    options => [`Okay Thanks!`, [leadTo(okayThanks)], `What is there to do around here?`, [leadTo(whatToDo)]],
];
const whatToDo = (): DialogueTree => [
    player => [Mood.neutral, `What is there to do around here?`],
    shabim => [
        Mood.confused,
        `Well, we are all very busy most of the time, tending to the pineapples. They are grown in a secret location, to stop thieves from raiding our most precious prize.`,
    ],
];
const okayThanks = (): DialogueTree => [player => [Mood.neutral, `Okay Thanks!`], shabim => [Mood.happy, `Good day Effendi!`]];
const goodbye = (): DialogueTree => [player => [Mood.neutral, `Goodbye!`], shabim => [Mood.neutral, `Very well, good day Effendi!`]];
const whoAreYou = (): DialogueTree => [
    player => [Mood.quiz, `Who are you?`],
    shabim => [Mood.happy, `I am Al Shabim Effendi! I am the leader of the Bedabin peoples!`],
    options => [
        `Okay Thanks!`,
        [leadTo(okayThanks)],
        `What is there to do around here?`,
        [leadTo(whatToDo)],
        `What is this place?`,
        [leadTo(whatPlace)],
    ],
];
const looksForBhasim = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I am looking for Al Zaba Bhasim.`],
    ...(stateOf(player).knowsOfBhasim
        ? [shabim => [Mood.bored, `I've already explained that he doesn't exist. Now, can we move on?`]]
        : [
              shabim => [
                  Mood.angry,
                  `Huh! You have been talking to the guards at the mining camp. Or worse, that cowardly mercenary captain. Al Zaba Bhasim does not exist, he is a figment of their imagination!`,
              ],
              shabim => [
                  Mood.neutral,
                  `Go back and tell this captain that if he wants to find this man he should search for him personally. See how much of his own time he would like to waste.`,
              ],
              execute(() => update(player, { knowsOfBhasim: true })),
          ]),
];
const noSorry = (): DialogueTree => [
    player => [Mood.neutral, `No, sorry.`],
    shabim => [Mood.neutral, `As you wish Effendi!`],
    shabim => [Mood.neutral, `Come back if you change your mind!`],
];
const kindOfCurious = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yes, I'm kind of curious.`],
    shabim => [
        Mood.neutral,
        `Okay Effendi, you need to follow the plans. You will need some special tools for this... There is an anvil in the other tent. You have my permission to use it, but show the plans to the guard.`,
    ],
    shabim => [
        Mood.neutral,
        `You have the plans and all the items needed. You should be able to complete the item on your own. Please bring me the item when it is finished.`,
    ],
    execute(() => reaches(player, Stage.mayUseAnvil)),
];
const seesPlans = (): DialogueTree => [
    shabim => [
        Mood.neutral,
        `Aha! I see you have the plans. This is great! However, these plans do indeed look very technical. My people have further need of your skills.`,
    ],
    shabim => [
        Mood.neutral,
        `If you can help us to manufacture this item, we will share its secret with you. Does this deal interest you effendi?`,
    ],
    options => [`Yes, I'm very interested.`, [leadTo(interested)], `No, sorry.`, [leadTo(noSorry)]],
];

// --- The pineapple, and what he wants for it ---

const looksForPineapple = (player: Player): DialogueTree =>
    stageOf(player) >= Stage.learnedDarts
        ? [
              player => [Mood.neutral, `I am looking for a pineapple.`],
              gives(player, PINEAPPLE),
              shabim => [Mood.neutral, `Here is another pineapple, try not to lose this one.`],
          ]
        : [
              player => [Mood.neutral, `I am looking for a pineapple.`],
              shabim => [
                  Mood.quiz,
                  `Oh yes, well that is interesting. Our sweet pineapples are renowned throughout the whole of Kharid ! And I'll give you one if you do me a favour?`,
              ],
              player => [Mood.shifty, `Oh yes?`],
              shabim => [
                  Mood.neutral,
                  `Captain Siad at the mining camp is holding some secret information. It is very important to us and we would like you to get it for us. It gives details of an interesting, yet ancient weapon.`,
              ],
              shabim => [
                  Mood.neutral,
                  `We would gladly share this information with you. All you have to do is gain access to his private room upstairs. We have a key for the chest that contains this information. Are you interested in our deal?`,
              ],
              options => [
                  `Yes, I'm interested.`,
                  [
                      player => [Mood.shifty, `Yes, I'm interested.`],
                      shabim => [Mood.happy, `That's great Effendi!`],
                      execute(() => {
                          reaches(player, Stage.hasBedabinKey);
                          if (!owns(player, BEDABIN_KEY)) {
                              giveOrDrop(player, { itemId: gameId(BEDABIN_KEY), amount: 1 });
                          }
                      }),
                      item => [BEDABIN_KEY, `Al Shabim gives you a key.`],
                      shabim => [Mood.neutral, `Here is a copy of the key that should give you access to the chest.`],
                      shabim => [Mood.happy, `Bring us back the plans inside the chest, they should be sealed. All haste to you Effendi!`],
                  ],
                  `Not at the moment.`,
                  [player => [Mood.neutral, `Not at the moment.`], shabim => [Mood.sad, `Very well Effendi!`]],
              ],
          ];

/** What he still needs, by what one has with one. */
const interested = (player: Player): DialogueTree => {
    const bar = carries(player, 'rs:bronze_bar');
    const feathers = player.inventory.amount(gameId(FEATHERS)) >= FEATHERS_NEEDED;
    const hammer = carries(player, 'rs:hammer');
    const bringThem = `Bring them to me and we'll continue to make the item.`;
    const lacks = bar
        ? feathers
            ? `Great, I can see that you have some feathers and a bar of Bronze, but you just need a hammer now.`
            : `Great, I can see that you have a bar of bronze. Now we just need some feathers${hammer ? '' : ' and a hammer'} before we can continue.`
        : feathers
          ? `Great, I can see that you have some feathers. Now we just need a bar of bronze${hammer ? '' : ' and a hammer'} before we can continue.`
          : `Great, we need the following items: a bar of pure bronze${hammer ? ' and 10 feathers' : ', 10 feathers and a hammer'}. ${bringThem}`;
    return [
        player => [Mood.neutral, `Yes, I'm very interested.`],
        ...(bar && feathers && hammer
            ? [
                  shabim => [
                      Mood.happy,
                      `Great, I can see that you have some feathers, a bar of Bronze and a hammer. Are you still willing to help make the weapon?`,
                  ],
                  options => [`Yes, I'm kind of curious.`, [leadTo(kindOfCurious)], `No, sorry.`, [leadTo(noSorry)]],
              ]
            : [shabim => [Mood.happy, lacks]]),
    ];
};

/** Everything changes hands at once, so that nobody who walks off in the middle is without the one thing or the other. */
const seesDart = (player: Player): DialogueTree => {
    const plans = carries(player, PLANS);
    const key = carries(player, BEDABIN_KEY);
    const noDarts = !carries(player, 'rs:bronze_dart');
    return [
        item => [DART, `You show Al Shabim the prototype dart.`],
        execute(() => {
            takeExactly(
                player,
                [DART, 1],
                ...(plans ? [[PLANS, 1] as [string, number]] : []),
                ...(key ? [[BEDABIN_KEY, 1] as [string, number]] : []),
            );
            reaches(player, Stage.learnedDarts);
            if (noDarts) {
                giveOrDrop(player, { itemId: gameId('rs:bronze_dart'), amount: DARTS });
            }
            giveOrDrop(player, { itemId: gameId(PINEAPPLE), amount: 1 });
        }),
        shabim => [Mood.neutral, `This is truly fantastic Effendi!`],
        ...(plans
            ? [
                  shabim => [Mood.neutral, `We will take the technical plans for the weapon as well.`],
                  item => [PLANS, `You hand over the technical plans for the weapon.`],
              ]
            : []),
        shabim => [
            Mood.neutral,
            `We are forever grateful for this gift. My advisors have discovered some secrets which we will share with you.`,
        ],
        text => `Al Shabim's advisors show you some advanced techniques for making the new weapon.`,
        ...(noDarts
            ? [
                  shabim => [Mood.neutral, `Please accept this selection of six bronze throwing darts as a token of our appreciation.`],
                  item => ['rs:bronze_dart', `You receive six bronze throwing darts from Al Shabim.`],
              ]
            : []),
        ...(key ? [shabim => [Mood.neutral, `I'll take that key off your hands as well effendi! Many thanks!`]] : []),
        item => [
            'rs:bronze_dart',
            `<col=000080>*** Dart Construction ***</col>\n<col=000080>Congratulations! You can now construct darts.</col>`,
        ],
        shabim => [Mood.neutral, `Oh, and here is your pineapple!`],
        item => [PINEAPPLE, `You receive a tasty looking pineapple from Al Shabim.`],
    ];
};

const lostThings = (player: Player): DialogueTree => [
    player => [
        Mood.neutral,
        stageOf(player) === Stage.madeTip ? `I've lost the plans and the dart tips!` : `I've lost the key and the plans!`,
    ],
    shabim => [Mood.neutral, `How very careless of you!`],
    text => `Al Shabim thinks for a moment.`,
    shabim => [Mood.confused, `The Captain may have some new plans drawn up. Go back and see if you can collect them.`],
    shabim => [Mood.neutral, `Here is the key you'll need for the chest!`],
    gives(player, BEDABIN_KEY),
    item => [BEDABIN_KEY, `Al Shabim gives you another key.`],
];
const lostKey = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I've lost the key!`],
    shabim => [Mood.angry, `How very careless of you! Here is another key, don't lose it this time !`],
    gives(player, BEDABIN_KEY),
    item => [BEDABIN_KEY, `Al Shabim gives you another key.`],
];

// --- The talk ---

const PLACE = [`What is this place?`, [leadTo((): DialogueTree => whatPlace())]];
const BYE = [`Goodbye!`, [leadTo((): DialogueTree => goodbye())]];
const PINE = [`I am looking for a pineapple.`, [leadTo((player: Player) => looksForPineapple(player))]];
const isMissing = (player: Player, ...keys: string[]): boolean => keys.every(key => !owns(player, key));

const talk = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    const hello: DialogueTree = [shabim => [Mood.neutral, `Hello Effendi!`]];
    if (stage >= Stage.learnedDarts) {
        const isWaiting = stage === Stage.learnedDarts && isMissing(player, PINEAPPLE);
        return [
            ...hello,
            shabim => [Mood.neutral, `Many thanks with your help previously Effendi!`],
            options => [...(isWaiting ? PINE : []), ...PLACE, ...BYE],
        ];
    }
    if (stage >= Stage.hasBedabinKey) {
        if (stage >= Stage.madeDart && carries(player, DART)) {
            return [...hello, ...seesDart(player)];
        }
        if (carries(player, PLANS)) {
            return [...hello, ...seesPlans()];
        }
        const lost = !isMissing(player, BEDABIN_KEY, PLANS)
            ? []
            : stage === Stage.hasBedabinKey
              ? [`I've lost the key!`, [leadTo(lostKey)]]
              : [`I've lost the key and the plans!`, [leadTo(lostThings)]];
        return [...hello, shabim => [Mood.neutral, `How are things going Effendi?`], options => [...lost, ...PLACE, ...BYE]];
    }
    const isAboutPineapple = stage === Stage.wantsPineapple;
    return [
        ...hello,
        shabim => [
            Mood.neutral,
            `I am Al Shabim, greetings on behalf of the Bedabin nomads.${isAboutPineapple ? ' Now... what can I do for you?' : ''}`,
        ],
        options => [
            ...(isAboutPineapple ? PINE : []),
            `Who are you?`,
            [leadTo(whoAreYou)],
            ...(!isAboutPineapple && stateOf(player).seeksBhasim ? [`I am looking for Al Zaba Bhasim.`, [leadTo(looksForBhasim)]] : []),
            ...PLACE,
        ],
    ];
};
export const talkToShabim = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'shabim' }], talk(player));
};

export const ON_SHABIM = [DART, PLANS];
export const holdsOutToShabim = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const isDart = findItem(item.itemId)!.key === DART;
    const tree: DialogueTree =
        stageOf(player) >= Stage.learnedDarts || isDone(player)
            ? isDart
                ? [
                      execute(() => takeExactly(player, [DART, 1])),
                      shabim => [Mood.neutral, `Where did you get this from Effendi! I'll have to confiscate this for your own safety!`],
                  ]
                : [
                      execute(() => takeExactly(player, [PLANS, 1])),
                      text => `Al Shabim takes the technical plans off you.`,
                      shabim => [Mood.neutral, `Thanks for the technical plans Effendi! We've been lost without them!`],
                  ]
            : isDart
              ? seesDart(player)
              : seesPlans();
    await dialogue([player, { npc, key: 'shabim' }], tree);
};

// --- The tent ---

export const TENT_DOOR = 2700;
const TENT_DOOR_OPEN = 2701;
const OUTSIDE = new Position(3169, 3045, 0);
const INSIDE = new Position(3169, 3046, 0);
const mayEnter = (player: Player): boolean => stateOf(player).mayEnterTent && stageOf(player) < Stage.learnedDarts;

const tentDoorFor = (player: Player) => activeWorld.findObjectAtLocation(player, TENT_DOOR, INSIDE).object;
const walksThrough = async (player: Player, action?: ObjectInteractionAction): Promise<void> => {
    const goesIn = player.position.y < INSIDE.y;
    if (!(await walkUpTo(player, goesIn ? OUTSIDE : INSIDE))) {
        return;
    }
    player.sendMessage(goesIn ? 'You walk into the tent.' : 'You walk back out of the tent.');
    const door = action?.object ?? tentDoorFor(player);
    if (door) {
        void swingDoor(player.instance, door, TENT_DOOR_OPEN);
    }
    stepThrough(player, (goesIn ? INSIDE : OUTSIDE).copy());
    await waitsThere(player, 2);
};
const allowedIn = (player: Player, ...words: DialogueTree): DialogueTree => [
    ...words,
    execute(() => update(player, { mayEnterTent: true })),
    comesTo(player, () => walksThrough(player)),
];
const withoutPlans = (player: Player): DialogueTree => [
    guard => [Mood.neutral, `Sorry, no one is allowed to enter.`],
    player => [Mood.neutral, `But Al Shabim said I could enter!`],
    guard => [Mood.neutral, `I can only let someone in who has plans for the secret weapon.`],
    ...(player.bank.has(PLANS)
        ? [player => [Mood.neutral, `Oh drat, I've gone and left those in my bank. I'll have to go and get them.`]]
        : []),
];
const isExpected = (player: Player): boolean => stageOf(player) >= Stage.mayUseAnvil && stageOf(player) < Stage.learnedDarts;
const THANKED: DialogueTree = [
    guard => [Mood.happy, `Sorry, but you can't use the tent without permission. But thanks for all your help with the Bedabin people.`],
];

export const talkToTentGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await talks(
        [player, { npc, key: 'guard' }],
        stageOf(player) >= Stage.learnedDarts
            ? THANKED
            : mayEnter(player)
              ? allowedIn(player, guard => [Mood.happy, `Oh, I remember you; yeah go on in. Hope the weapon construction is going okay.`])
              : !isExpected(player)
                ? [guard => [Mood.angry, `Sorry, but you can't use the tent without permission. Orders of Al Shabim.`]]
                : carries(player, PLANS)
                  ? allowedIn(player, guard => [Mood.neutral, `Okay, you can go in, Al Shabim has told me about you.`])
                  : withoutPlans(player),
    );
};
export const opensTent = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (player.position.y >= INSIDE.y || mayEnter(player)) {
        // Whoever is inside gets out again, whatever has become of their leave
        await walksThrough(player, action);
        return;
    }
    const npc = npcNear(player, TENT_GUARD, 5);
    if (!npc) {
        return;
    }
    await talks(
        [player, { npc, key: 'guard' }],
        stageOf(player) >= Stage.learnedDarts
            ? THANKED
            : !isExpected(player)
              ? [guard => [Mood.confused, `Sorry, this is a private tent, no one is allowed in. Orders of Al Shabim...`]]
              : carries(player, PLANS)
                ? allowedIn(
                      player,
                      player => [Mood.neutral, `Al Shabim said I could enter, here are the plans!`],
                      guard => [Mood.happy, `Okay go ahead.`],
                  )
                : withoutPlans(player),
    );
};
export const showsPlansToGuard = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    const stage = stageOf(player);
    await talks(
        [player, { npc, key: 'guard' }],
        stage >= Stage.learnedDarts
            ? [
                  execute(() => takeExactly(player, [PLANS, 1])),
                  guard => [
                      Mood.neutral,
                      `Sorry, but you can't use the tent without permission. But thanks for all your help with the Bedabin people. And we'll take those plans off your hands as well!`,
                  ],
              ]
            : isExpected(player)
              ? allowedIn(player, guard => [Mood.neutral, `Okay, you can go in, Al Shabim has told me about you.`])
              : [
                    guard => [
                        Mood.neutral,
                        `Hmm, those plans look interesting. Go and show them to Al Shabim... I'm sure he'll be pleased to see them.`,
                    ],
                ],
    );
};
