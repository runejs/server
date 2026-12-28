import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { PET_ROCK } from './lalli';
import { fremennikName, isFremennik } from './stages';

/**
 * Two of Rellekka on Waterbirth Island, who trade with whoever has killed there: Askeladden up on the island, for beer and for what the
 * dagannoths leave, and Bardur below it, for armour of theirs. In the OSRS wiki's words (Transcript:Askeladden, Transcript:Bardur), of which
 * Bardur's to one of the tribe, his trade and their faces are recorded (OSRS 91 t13281 to t13297; his first in 1768 t13280 too).
 *
 * UNVERIFIED (FT-39): the words of the rest, their faces, and what is paid. A film or a page of 2006 of either's trade would settle them.
 */
export const ASKELADDEN_ON_THE_ISLAND = 'rs:askeladden:2439';
export const BARDUR = 'rs:bardur';

const KEG = 'rs:keg_of_beer:3801';
const HIDES = ['rs:dagannoth_hide'];
const PARTS: Record<string, string[]> = {
    'Darkened Hides': HIDES,
    'Rock Shells': ['rs:rock_shell_chunk', 'rs:rock_shell_shard', 'rs:rock_shell_splinter'],
    'Wallasalki Bones': ['rs:fibula_piece', 'rs:ribcage_piece', 'rs:skull_piece'],
    'Lightened Hides': ['rs:circular_hide', 'rs:flattened_hide', 'rs:stretched_hide'],
};
export const ANIMAL_PARTS = Object.values(PARTS).flat();

const amountOf = (player: Player, keys: string[]): number => keys.reduce((sum, key) => sum + player.inventory.amount(gameId(key)), 0);
/** So many of them away, one after another, and as much of something else for each. */
const trades = (player: Player, keys: string[], most: number, { itemId, amount }: { itemId: number; amount: number }): void => {
    let traded = 0;
    for (const key of keys) {
        while (traded < most && player.removeFirstItem(key) !== -1) {
            traded++;
            giveOrDrop(player, { itemId, amount });
        }
    }
};

/** To one of the tribe more, and better. */
const pays = (player: Player): number => (isFremennik(player) ? 700 : 500);
const foodFor = (player: Player): { key: string; named: string } =>
    isFremennik(player) ? { key: 'rs:lobster', named: 'cooked lobsters' } : { key: 'rs:tuna', named: 'cooked tuna' };

const sellsKegs = (player: Player, most: number): void => trades(player, [KEG], most, { itemId: gameId('rs:coins'), amount: pays(player) });
const tradesParts = (player: Player, keys: string[]): void =>
    trades(player, keys, amountOf(player, keys), { itemId: gameId(foodFor(player).key), amount: 1 });

const NO_TRUST: DialogueTree = [
    player => [Mood.neutral, `No offence Askeladden, and it's not that I don't trust you... Er, actually it is that I don't trust you.`],
    askeladden => [Mood.sad, `Aw, buddy... What did I ever do to you?`],
    askeladden => [Mood.happy, `Well, if ya change your mind, I'm gonna be here waiting for a drink, buddy!`],
];

const sellsOne = (player: Player): DialogueTree =>
    amountOf(player, [KEG]) === 0
        ? [player => [Mood.neutral, `But I don't have any kegs of beer to sell...`]]
        : [
              execute(() => sellsKegs(player, 1)),
              text => `You sell Askeladden a Keg of Beer.`,
              options => titled('Sell another Keg?', [`YES`, [leadTo(sellsOne)], `NO`, []]),
          ];

const kegsForMoney = (player: Player): DialogueTree => [
    ...(isFremennik(player)
        ? [
              askeladden => [Mood.quiz, `Wanna sell me kegs of beer for 700 gold coins each buddy?`],
              player => [Mood.confused, `Um... Aren't you a little... ...young to be drinking so much?`],
              askeladden => [
                  Mood.angry,
                  `Hey, don't talk to me like that buddy! I've done all the trials you have and I'm just as mucha Fremennik as you are!`,
              ],
              askeladden => [Mood.angry, `Now are ya gonna sell me some beer, or are you going to cry about it all day?`],
          ]
        : [
              askeladden => [Mood.quiz, `Wanna sell me ya kegs of beer for 500 gold coins each outerlander?`],
              player => [Mood.confused, `I don't know... Seems a little off to sell alcohol to a child...`],
              askeladden => [Mood.angry, `Hey, don't judge our customs outerlander! Now you want the cash or you want to bug me?`],
          ]),
    options =>
        titled('Would you like to sell your kegs of beer?', [
            `YES`,
            [
                askeladden => [Mood.quiz, `You wanna sell me the lot buddy, or one at a time?`],
                options => [
                    `Sell all Kegs`,
                    [execute(() => sellsKegs(player, amountOf(player, [KEG]))), text => `You sell Askeladden your Kegs of Beer.`],
                    `Sell One Keg`,
                    [leadTo(sellsOne)],
                ],
            ],
            `NO`,
            [leadTo(() => NO_TRUST)],
        ]),
];

const partsForFood = (player: Player): DialogueTree => [
    leadTo(() => [
        askeladden => [
            Mood.quiz,
            isFremennik(player)
                ? `I'll trade ya animal parts for cooked lobsters if ya interested buddy!`
                : `I'll trade ya animal parts for cooked tuna, ya interested outerlander?`,
        ],
    ]),
    options =>
        titled('Would you like to trade animal parts for food?', [
            `YES`,
            [
                askeladden => [Mood.quiz, `You wanna trade me the lot buddy, or just one type?`],
                options => [
                    `Trade all parts`,
                    [execute(() => tradesParts(player, ANIMAL_PARTS)), text => `You trade Askeladden your animal parts for food.`],
                    `Sell one type only`,
                    [
                        askeladden => [Mood.quiz, `What ya selling buddy?`],
                        options => [
                            ...Object.entries(PARTS)
                                .filter(([, keys]) => amountOf(player, keys) > 0)
                                .flatMap(([sort, keys]) => [
                                    sort,
                                    [execute(() => tradesParts(player, keys)), text => `You trade the parts for food.`],
                                ]),
                            `Nothing`,
                            [leadTo(() => NO_TRUST)],
                        ],
                    ],
                ],
            ],
            `NO`,
            [leadTo(() => NO_TRUST)],
        ]),
];

const whatThereIs = (player: Player): DialogueTree => {
    const kegs = amountOf(player, [KEG]) > 0;
    const parts = amountOf(player, ANIMAL_PARTS) > 0;
    if (kegs && parts) {
        return [
            options =>
                titled('What would you like to trade?', [
                    `Kegs for money`,
                    [leadTo(kegsForMoney)],
                    `Animal parts for food`,
                    [leadTo(partsForFood)],
                    `Nothing`,
                    [leadTo(() => NO_TRUST)],
                ]),
        ];
    }
    if (kegs) {
        return kegsForMoney(player);
    }
    return parts
        ? partsForFood(player)
        : [
              player => [Mood.sad, `No... I don't have anything like that with me...`],
              askeladden => [
                  Mood.neutral,
                  `Well, I'm not going back down there until I get a drink buddy! Come see me if you find me a keg, I pay good money!`,
              ],
          ];
};

const toOneOfThem = (player: Player): DialogueTree => [
    askeladden => [Mood.happy, `Hi buddy! Or do ya want me to call ya ${fremennikName(player)} now?`],
    options => [
        `Ask what Askeladden is doing here`,
        [
            player => [
                Mood.quiz,
                `Askeladden, what on RuneScape are you doing up here? And by the way, the name is ${player.displayName}.`,
            ],
            askeladden => [Mood.happy, `Sure thing, buddy!`],
            askeladden => [
                Mood.neutral,
                `I was down in that cave killing dagger-mouths! It was fun! But then I got thirsty, so came up here for a bit of a rest...`,
            ],
            askeladden => [
                Mood.neutral,
                `Hey buddy, I'll tell you what, if you got any kegs of beer on ya, I'll buy them off ya for 700 gold coins each!`,
            ],
            askeladden => [Mood.neutral, `If ya found any animal parts killing dagger-mouths I'll trade ya for them too!`],
            leadTo(whatThereIs),
        ],
        `Ask for a new pet rock`,
        [leadTo(asksForRock)],
    ],
];
const asksForRock = (player: Player): DialogueTree =>
    player.inventory.hasSpace()
        ? [
              player => [Mood.sad, `Can I have another pet rock? I lost mine...`],
              execute(() => player.giveItem(PET_ROCK)),
              askeladden => [Mood.happy, `Well it's sure a weird place to ask for it buddy, but I have hundreds of them! Go wild!`],
          ]
        : [execute(() => player.sendMessage(`Your inventory is too full to accept another 'pet rock'.`))];

const toAnOuterlander = (): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    askeladden => [Mood.happy, `Hey there, buddy. You're an outerlander, huh?`],
    askeladden => [Mood.happy, `Didn't think old Jarvald would let an outerlander come kill dagger-mouths with him!`],
    player => [Mood.quiz, `Well, obviously he did. So what are you doing up here?`],
    askeladden => [Mood.neutral, `Well buddy, let me tell you, killing those dagger-mouths is sure thirsty work!`],
    askeladden => [Mood.neutral, `If you got a keg of beer on you I'll buy it off ya for 500 gold coins, buddy!`],
    askeladden => [Mood.neutral, `Or if you got any animal parts, I'll trade ya something for 'em!`],
    leadTo(whatThereIs),
];

export const talkToAskeladdenOnTheIsland: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'askeladden' }], (isFremennik(player) ? toOneOfThem : toAnOuterlander)(player));
};

/** One thing of theirs at a time, for one of his. */
const takesOne = (player: Player, itemId: number, forIt: string): void => {
    if (player.removeFirstItem(itemId) !== -1) {
        giveOrDrop(player, { itemId: gameId(forIt), amount: 1 });
    }
};
export const partOnAskeladden: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    await dialogue(
        [player, { npc, key: 'askeladden' }],
        [
            askeladden => [Mood.quiz, `Hey buddy, I'll trade ya that for some food! Ya interested?`],
            options => [
                `YES`,
                [execute(() => takesOne(player, item.itemId, foodFor(player).key))],
                `NO`,
                [askeladden => [Mood.neutral, `Okay buddy, suit yerself!`]],
            ],
        ],
    );
};

const toWarriorOfHis = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello there Bardur. How's it going?`],
    bardur => [Mood.neutral, `I have been here all the long day, slaughtering the daggermouth spawns so that none may pass!`],
    bardur => [Mood.neutral, `My sword arm grows weary, and the blood of my foes hangs heavy upon my clothing!`],
    player => [Mood.quiz, `Can you tell me anything about the caves down here?`],
    bardur => [
        Mood.neutral,
        `Aye, that I can ${fremennikName(player)}! Yonder lies the lair of the daggermouth kings, the three beasts of legend!`,
    ],
    bardur => [Mood.happy, `I train my skills upon its foul brood, to prepare myself for the fight ahead!`],
    player => [Mood.quiz, `Okay, thanks Bardur. Do you have any food with you?`],
    bardur => [Mood.neutral, `Ah, you did not come prepared ${fremennikName(player)}?`],
    bardur => [Mood.neutral, `I have nothing to spare, but my equipment grows weaker under the onslaught of the dagger-mouth spawns!`],
    bardur => [Mood.neutral, `I will trade you a finely cooked shark if you have a replacement for my helm, my shield or my blade...`],
    bardur => [Mood.neutral, `Give me any equipment you wish to trade, and I will pay you a shark for it.`],
];
const FROM_AN_OUTERLANDER: DialogueTree = [
    bardur => [Mood.angry, `Ah! Outerlander! Do not interrupt me in my business! I must cull these fiends!`],
    player => [Mood.quiz, `What are you doing down here?`],
    bardur => [Mood.angry, `Only an outerlander would ask such a question! Is it not obvious what I am doing?`],
    bardur => [
        Mood.neutral,
        `I kill the daggermouths for glory and for sport! When I have had my fill, I move on to the daggermouths' lair!`,
    ],
    player => [Mood.confused, `Erm... okay then. I'll leave you to it.`],
];
export const talkToBardur: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'bardur' }], isFremennik(player) ? toWarriorOfHis(player) : FROM_AN_OUTERLANDER);
};

const HIS_KIT = ['rs:fremennik_blade', 'rs:fremennik_helm', 'rs:fremennik_shield'];
const offersShark = (player: Player, itemId: number): DialogueTree => [
    bardur => [Mood.neutral, `Ah, just what I was looking for! You wish to trade me that for a cooked shark?`],
    options =>
        titled('Trade with Bardur?', [
            `YES`,
            [
                execute(() => takesOne(player, itemId, 'rs:shark')),
                bardur => [
                    Mood.neutral,
                    `Ah, this will serve me well as a backup! My thanks to you ${fremennikName(player)}, I trust we will one day sing songs together of glorious battles in the Rellekka longhall!`,
                ],
            ],
            `NO`,
            [
                bardur => [
                    Mood.neutral,
                    `As you wish, ${fremennikName(player)} My weapons have lasted me this long, I will keep my trust in them yet.`,
                ],
            ],
        ]),
];
export const itemOnBardur: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const says = (npc: Npc, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'bardur' }], tree);
    const isHisKit = HIS_KIT.some(key => gameId(key) === item.itemId);
    if (!isFremennik(player)) {
        await says(npc, [
            bardur => [Mood.angry, `I do not trust you outerlander, I will not accept your gifts, no matter what your intention...`],
        ]);
    } else if (isHisKit) {
        await says(npc, offersShark(player, item.itemId));
    } else {
        await says(npc, [
            bardur => [
                Mood.neutral,
                `No ${fremennikName(player)}, I will trade you my finely cooked shark for a trusty Fremennik blade, a sturdy Fremennik helm, or a mighty Fremennik shield...`,
            ],
            bardur => [Mood.neutral, `I have no interest in that... thing... you are trying to offload on me.`],
        ]);
    }
};
