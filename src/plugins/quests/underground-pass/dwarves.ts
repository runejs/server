import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { ownsAny } from '@plugins/combat/core/drop-for';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsBeside } from '@plugins/quests/waits-there';
import { hurt } from '@plugins/skills/agility/obstacles';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { Item, Stage, carries, gives, goesFrom, stageOf } from './stages';

/** The three dwarves who have not been turned: nilhoof.rs2, klank.rs2, kamen.rs2. The first is "Niloof" in our cache and on both films. */

const SEEK_THE_WITCH: DialogueTree = [
    niloof => [Mood.shock, `Back away! Back away! ....Wait. ...You're human!`],
    player => [Mood.happy, `That's right, I'm on a quest for King Lathas. We need to find a way through these caverns.`],
    niloof => [
        Mood.neutral,
        `Ha ha, listen up. We came here as miners decades ago, completely unaware of the evil that lurked here. There's no way through, not while Iban still rules. He controls the gateway, the only way to the other side.`,
    ],
    player => [Mood.confused, `What gateway?`],
    niloof => [
        Mood.neutral,
        `It once stood as the 'Well of Voyage'. A gateway to the West. Now Iban's moulded it into a pit of the damned, a portal to Zamorak's darkest realms.`,
    ],
    niloof => [Mood.neutral, `He sends his followers there, never to return. Only once Iban is destroyed can the well be restored.`],
    player => [Mood.neutral, `But how?`],
    niloof => [
        Mood.neutral,
        `If I knew, I would have slain him already. Seek out the Witch, his guide, his only confidante. Only she knows how to rid us of Iban.`,
    ],
    niloof => [Mood.neutral, `She lives on the platforms above, we dare not go there. Here, take some food to aid your journey.`],
];
const FIND_HER: DialogueTree = [
    player => [Mood.happy, `Hello Niloof.`],
    niloof => [Mood.happy, `So you still live, not many survive down here.`],
    player => [Mood.neutral, `As I can see.`],
    niloof => [Mood.neutral, `Don't stay too long traveller. Iban's calls will soon penetrate your delicate human mind.`],
    niloof => [
        Mood.neutral,
        `You'll also become one of his minions... You must go above and find the witch Kardia. She holds the secret to Iban's destruction.`,
    ],
];
/** What she had in her chest is found again by him, as often as it is lost. */
const KNOWS_THE_DOLL = (player: Player): DialogueTree => [
    player => [Mood.happy, `Niloof, I found the Witch's house.`],
    niloof => [Mood.neutral, `And...?`],
    ...(carries(player, Item.doll)
        ? [player => [Mood.neutral, `I found a strange doll.`]]
        : [
              player => [Mood.neutral, `I found a strange doll and a book, but I've lost the doll.`],
              niloof => [Mood.neutral, `Well it's a good job I found it.`],
              execute(() => gives(player, Item.doll)),
          ]),
    niloof => [
        Mood.neutral,
        `The witch's rag doll. This here be black magic traveller. Iban was magically conjured in that very item. His four elements of being are guarded somewhere in this cave...`,
    ],
    niloof => [
        Mood.neutral,
        `His shadow, his flesh, his conscience and his blood. If you can retrieve these, with the flask, you will be able destroy Iban and resurrect the 'Well of Voyage'.`,
    ],
    ...(carries(player, Item.history)
        ? []
        : [
              niloof => [Mood.confused, `I found this old book... I'm not sure if it's of any use to you traveller.`],
              execute(() => gives(player, Item.history)),
              player => [Mood.happy, `Thanks Niloof.`],
          ]),
];
const THANKS_THE_STARS = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hi Niloof.`],
    niloof => [Mood.happy, `Traveller, thank the stars you're still around! ...I thought your time had come.`],
    player => [Mood.happy, `I've still a few years in me yet.`],
    ...(carries(player, Item.doll)
        ? []
        : [
              niloof => [Mood.neutral, `I found something I think you need traveller...`],
              player => [Mood.neutral, `The doll?`],
              niloof => [Mood.neutral, `I found it while slaying some of the soulless. Here you go.`],
              execute(() => {
                  gives(player, Item.doll);
                  player.sendMessage('Niloof gives you the doll of Iban');
              }),
          ]),
    ...(carries(player, Item.history)
        ? []
        : [
              niloof => [Mood.neutral, `I also found this old journal. I don't know if it's of any importance.`],
              player => [Mood.happy, `That's great Niloof.`],
              execute(() => gives(player, Item.history)),
              player => [Mood.neutral, `It's about time I dealt with Iban.`],
              niloof => [Mood.neutral, `Good luck to you, you'll need it. May the strength of the Elders be with you...`],
              player => [Mood.neutral, `Take care Niloof.`],
          ]),
];

export const talkToNiloof: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'niloof' }];
    const stage = stageOf(player);
    if (stage >= Stage.ibanIsDead) {
        player.sendMessage('The Dwarf seems to be busy...');
        return;
    }
    if (stage === Stage.facedIban) {
        await dialogue(speakers, THANKS_THE_STARS(player));
        return;
    }
    if (stage === Stage.hasDoll) {
        await dialogue(speakers, KNOWS_THE_DOLL(player));
        return;
    }
    if (stage === Stage.metNiloof) {
        await dialogue(speakers, FIND_HER);
        return;
    }
    if (!(await dialogue(speakers, SEEK_THE_WITCH)) || !goesFrom(player, Stage.inCavern, Stage.metNiloof)) {
        return;
    }
    player.sendMessage('Niloof gives you some food...');
    ['rs:meat_pie:0', 'rs:meat_pie:0', 'rs:meat_pizza:0'].forEach(food => gives(player, food));
    if (await waitsBeside(player, 2)) {
        await dialogue(speakers, [
            player => [Mood.happy, `Thanks Niloof, take care.`],
            // RuneScape's transcript has him answer
            niloof => [Mood.neutral, `You too.`],
        ]);
    }
};

const WHAT_HAPPENED = `What happened to them?`;
const BAD_BREATH = `No wonder their breath was so bad!`;
const tinderbox = (player: Player, ...before: DialogueTree): DialogueTree =>
    carries(player, Item.tinderbox)
        ? []
        : [
              ...before,
              execute(() => {
                  player.sendMessage('Klank gives you a tinderbox.');
                  gives(player, Item.tinderbox);
              }),
          ];
const LAST_BLACKSMITH = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello my good man.`],
    klank => [
        Mood.happy,
        `Good day to you outsider. I'm Klank, I'm the only blacksmith still alive down here. In fact we're the only ones that haven't yet turned.`,
    ],
    klank => [Mood.shock, `If you're not careful you'll become one of them too!`],
    player => [Mood.confused, `Who?.. Iban's followers?`],
    klank => [Mood.neutral, `They're not followers, they're slaves, they're the Soulless...`],
    options => [
        WHAT_HAPPENED,
        [
            player => [Mood.neutral, WHAT_HAPPENED],
            klank => [
                Mood.neutral,
                `They were normal once, adventurers, treasure hunters. But men are weak, they couldn't ignore the voices.`,
            ],
            klank => [Mood.sad, `Now they all seem to think with one conscience... As if they're being controlled by one being...`],
            player => [Mood.confused, `Iban?`],
            klank => [
                Mood.neutral,
                `Maybe... maybe Zamorak himself. Those who try and fight it Iban locks in cages, until their minds are too weak to resist.`,
            ],
            klank => [Mood.sad, `Eventually they all fall to his control...`],
        ],
        BAD_BREATH,
        [
            player => [Mood.shock, BAD_BREATH],
            klank => [Mood.angry, `You think this is funny... Eh?`],
            player => [Mood.bored, `Not really, just trying to lighten up the conversation.`],
            klank => [Mood.neutral, `Hmph!`],
        ],
    ],
    ...tinderbox(player, klank => [Mood.neutral, `Here take this, I don't need it.`]),
];
const givesGauntlets = (player: Player): DialogueTree => {
    if (player.hasItemOnPerson(Item.gauntlets)) {
        return [klank => [Mood.happy, `Oh... you have a pair of my gauntlets, look after them.`]];
    }
    if (ownsAny(player, Item.gauntlets)) {
        return [klank => [Mood.happy, `Oh... you have a pair of my gauntlets. I'd get them from your bank if I were you.`]];
    }
    return [
        execute(() => {
            player.sendMessage('Klank gives you a pair of gauntlets.');
            gives(player, Item.gauntlets);
        }),
    ];
};
const A_GIFT = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hi Klank.`],
    klank => [Mood.shock, `Traveller, I hear you plan to destroy Iban?`],
    player => [Mood.happy, `That's right.`],
    klank => [
        Mood.happy,
        `I have a gift for you, they may help. I crafted these long ago to protect myself from the teeth of the Soulless, their bite is vicious.`,
    ],
    klank => [Mood.sad, `I haven't seen another pair which can withstand their jaws...`],
    ...tinderbox(player),
    ...givesGauntlets(player),
    player => [Mood.happy, `Thanks Klank.`],
    klank => [Mood.happy, `Good luck traveller, give Iban a slap for me!`],
];
const PRICE = 5000;
const ANY_MORE = `Have you anymore gauntlets?`;
const TAKE_CARE = `Take care Klank.`;
const JOKING = `5000, you must be joking!`;
const TAKES_A_PAIR = `Okay then, I'll take a pair.`;
const STILL_AROUND = (player: Player, buys: () => void): DialogueTree => [
    player => [Mood.happy, `Hello Klank.`],
    klank => [Mood.happy, `Hello again adventurer, so you're still around?`],
    player => [Mood.happy, `Still here!`],
    options => [
        ANY_MORE,
        [
            player => [Mood.neutral, `Have you any more gauntlets?`],
            klank => [Mood.neutral, `Well..yes, but they're not cheap to make. I'll have to sell you a pair...`],
            player => [Mood.neutral, `How much?`],
            klank => [Mood.neutral, `${PRICE} coins.`],
            options => [
                JOKING,
                [player => [Mood.angry, JOKING], klank => [Mood.angry, `We don't joke down here friend...`]],
                TAKES_A_PAIR,
                [
                    player => [Mood.neutral, TAKES_A_PAIR],
                    ...(coinsHeld(player) < PRICE
                        ? [
                              player => [Mood.sad, `Oh dear, I haven't enough money...`],
                              klank => [Mood.neutral, `Sorry, I can't sell them any cheaper than that.`],
                          ]
                        : [execute(buys)]),
                ],
            ],
        ],
        TAKE_CARE,
        [player => [Mood.happy, TAKE_CARE], klank => [Mood.happy, `You too adventurer...`]],
    ],
];

export const talkToKlank: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'klank' }];
    const stage = stageOf(player);
    if (stage < Stage.hasDoll) {
        await dialogue(speakers, LAST_BLACKSMITH(player));
        return;
    }
    if (stage === Stage.hasDoll) {
        await dialogue(speakers, A_GIFT(player));
        return;
    }
    let buys = false;
    await dialogue(
        speakers,
        STILL_AROUND(player, () => {
            buys = true;
        }),
    );
    if (!buys || coinsHeld(player) < PRICE) {
        return;
    }
    payCoins(player, PRICE);
    gives(player, Item.gauntlets);
    player.sendMessage(`You give Klank ${PRICE} coins...`);
    if (await waitsBeside(player, 3)) {
        await dialogue(speakers, [
            klank => [Mood.happy, `There you go... I hope they help.`],
            player => [Mood.happy, `I'll see you around Klank.`],
        ]);
    }
};

const OKAY = `Okay then.`;
const NO_THANKS = `No thanks.`;
const MEAL = ['rs:meat_pie:0', 'rs:stew', 'rs:bread'];
const MEAL_COSTS = 75;
/** Taken off Agility, and put on Strength. */
const BREW = { agility: 3, strength: 1 };
const givesMeal = (player: Player): void => MEAL.forEach(food => gives(player, food));

export const talkToKamen: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'kamen' }];
    player.sendMessage('He looks a little drunk.');
    npc.say('Hic!');
    if (!(await waitsBeside(player, 1))) {
        return;
    }
    let drinks = false;
    await dialogue(speakers, [
        player => [Mood.neutral, `Hi there, you okay?`],
        kamen => [Mood.sad, `Ooooh, my head ...I'm fried.`],
        player => [Mood.confused, `What's wrong?`],
        kamen => [Mood.neutral, `Too much of this home brew my friend. We make it from plant roots, but it blows your head off.`],
        kamen => [Mood.shifty, `You don't wanna put it near any naked flames. Want some?`],
        options => [
            OKAY,
            [
                player => [Mood.happy, OKAY],
                kamen => [Mood.happy, `Here you go... Hic!`],
                execute(() => {
                    drinks = true;
                }),
            ],
            NO_THANKS,
            [
                player => [Mood.neutral, NO_THANKS],
                kamen => [Mood.happy, `Your losh... Hic!`],
                kamen => [Mood.happy, `Well maybe a good meal? I could part with some food for a few coins.`],
                options => [
                    OKAY,
                    [
                        player => [Mood.happy, OKAY],
                        kamen => [Mood.happy, `${MEAL_COSTS} coins pleashe.`],
                        ...(coinsHeld(player) < MEAL_COSTS
                            ? [
                                  player => [Mood.sad, `Oh dear, I haven't enough money...`],
                                  kamen => [Mood.neutral, `Sorry, I can't just give it away to anyone that walks past.`],
                              ]
                            : [
                                  player => [Mood.happy, `Here you go.`],
                                  execute(() => {
                                      if (coinsHeld(player) >= MEAL_COSTS) {
                                          payCoins(player, MEAL_COSTS);
                                          givesMeal(player);
                                      }
                                  }),
                                  kamen => [Mood.neutral, `Thanks... Eat well.`],
                              ]),
                    ],
                    NO_THANKS,
                    [player => [Mood.neutral, NO_THANKS], kamen => [Mood.happy, `Well come back any time.`]],
                ],
            ],
        ],
    ]);
    if (!drinks || !player.inWorld) {
        return;
    }
    player.sendMessage("You take a sip of brew from Kamen's glass..");
    player.sendMessage('It tastes horrific and burns your throat.');
    player.overhead('Aaarrgghh!');
    const { agility, strength } = player.skills;
    player.skills.setLevel('agility', Math.max(agility.level - BREW.agility, 0));
    player.skills.setLevel('strength', Math.max(strength.level, strength.levelForExp + BREW.strength));
    const feeds = evenIfTheyLeave(player, () => givesMeal(player));
    const stays = await waitsBeside(player, 1);
    feeds();
    if (!stays) {
        return;
    }
    player.sendMessage('The dwarf kindly gives you some food to help you recover from the ghastly drink.');
    if (!(await waitsBeside(player, 0))) {
        return;
    }
    hurt(player, randomBetween(3, 5));
    await dialogue(speakers, [
        kamen => [Mood.happy, `Ha ha! I warned you - it's strong stuff.\nHave a good meal; it may sober you up a bit.`],
    ]);
};
