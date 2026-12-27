import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import {
    CLIMBING_BOOTS,
    COINS,
    HALF_LOW_IN_BOX,
    LOW_IN_BOX,
    SECRET_WAY_MAP,
    SPIKED_BOOTS,
    WayUp,
    carries,
    comesFrom,
    isDone,
    owns,
    wayUpOf,
} from './stages';

/** Tenzing, the sherpa: death_sherpa.rs2. His shop after the quest is recorded, line for line (OSRS 3252 t6841). What he knows of trollweiss is Troll Romance's. */
const BREAD = 'rs:bread';
const TROUT = 'rs:trout';
export const LOAVES = 10;
export const FISH = 10;
const PRICE = 12;

const gives = (player: Player, itemKey: string, line: string): void => {
    giveOrDrop(player, { itemId: gameId(itemKey), amount: 1 });
    player.sendMessage(line);
};

const BUY = `Can I buy some Climbing boots?`;
const SHERPA = `What does a Sherpa do?`;
const FOUND = `How did you find out about the secret way?`;
const PLACE = `Nice place you have here.`;
const SOLD = 'Tenzing has given you some Climbing boots.';

const sellsBoots = (player: Player): DialogueTree => {
    const purse = player.hasCoins(PRICE);
    if (purse === -1) {
        return [player => [Mood.neutral, `I don't have the money on me.`], leadTo(anythingElse)];
    }
    const { amount } = player.inventory.items[purse]!;
    if (amount === PRICE) {
        player.removeItem(purse);
    } else {
        player.inventory.set(purse, { itemId: gameId(COINS), amount: amount - PRICE });
    }
    gives(player, CLIMBING_BOOTS, SOLD);
    return [item => [CLIMBING_BOOTS, SOLD, LOW_IN_BOX], leadTo(anythingElse)];
};

const keepsShop = (): DialogueTree => [
    options => [
        BUY,
        [
            player => [Mood.neutral, BUY],
            tenzing => [Mood.neutral, `Sure, I'll sell you some in your size for 12 gold.`],
            options => [
                `OK, sounds good.`,
                [player => [Mood.neutral, `OK, sounds good.`], leadTo(sellsBoots)],
                `No, thanks.`,
                [player => [Mood.neutral, `No, thanks.`], leadTo(anythingElse)],
            ],
        ],
        SHERPA,
        [
            player => [Mood.neutral, SHERPA],
            tenzing => [Mood.neutral, `We are expert guides that take adventurers, such as yourself, on mountaineering expeditions.`],
            leadTo(anythingElse),
        ],
        FOUND,
        [
            player => [Mood.neutral, FOUND],
            tenzing => [
                Mood.neutral,
                `I used to take adventurers up Death Plateau and further north before the trolls came. I know these mountains well.`,
            ],
            leadTo(anythingElse),
        ],
        PLACE,
        [
            player => [Mood.neutral, PLACE],
            tenzing => [
                Mood.neutral,
                `Thanks, I built it myself! I'm usually self sufficient but I can't earn any money with the trolls camped on Death Plateau.`,
            ],
            player => [Mood.neutral, `Now that the Imperial Guard know about the secret way they will be able to destroy the trolls!`],
            tenzing => [Mood.neutral, `Let us hope so traveller!`],
            leadTo(anythingElse),
        ],
        `Nothing, thanks!`,
        [player => [Mood.happy, `Nothing, thanks!`]],
    ],
];
const anythingElse = (): DialogueTree => [tenzing => [Mood.neutral, `Was there anything else?`], leadTo(keepsShop)];

/** Before Saba has spoken of him he says nothing through his door that would let anybody in: he is met by this talk alone. */
const isAsked = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello!`],
    tenzing => [Mood.happy, `Hello. How can I help?`],
    player => [
        Mood.neutral,
        `I'm helping the Imperial Guard. They need to find a way to sneak up Death Plateau to destroy the troll camp! Saba seemed to think you'd be able to help.`,
    ],
    tenzing => [Mood.neutral, `Ah...Saba is still alive and kicking?`],
    player => [Mood.happy, `Yeh, he seemed very bitter.`],
    tenzing => [Mood.laugh, `That's Saba alright!`],
    tenzing => [
        Mood.neutral,
        `I do know of a secret way up to Death Plateau, the Imperial Guard would be able to use it at night and not be seen until it was too late!`,
    ],
    tenzing => [Mood.neutral, `I'd be happy to show you it if you do something for me first.`],
    player => [Mood.neutral, `Name it.`],
    tenzing => [
        Mood.neutral,
        `I don't get into town much and I'm getting low on supplies. I need ten loaves of bread and ten cooked trout, that should see me through the winter.`,
    ],
    player => [Mood.confused, `Anything else?`],
    tenzing => [
        Mood.neutral,
        `Yes. My climbing boots need to have new spikes, so can you take them to Dunstan in Burthorpe? He always puts my spikes on for me.`,
    ],
    options => [
        `OK, I'll get those for you.`,
        [
            execute(() => {
                if (wayUpOf(player) === WayUp.heardOfSherpa) {
                    comesFrom(player, WayUp.heardOfSherpa, WayUp.metTenzing);
                    giveOrDrop(player, { itemId: gameId(CLIMBING_BOOTS), amount: 1 });
                }
            }),
            player => [Mood.neutral, `OK, I'll get those for you.`],
            tenzing => [Mood.happy, `Thank you traveller!`],
            item => [CLIMBING_BOOTS, `Tenzing has given you his climbing boots.`, LOW_IN_BOX],
        ],
        `I'll find the secret way for myself.`,
        [player => [Mood.neutral, `I'll find the secret way for myself.`], tenzing => [Mood.angry, `Hmph.`]],
    ],
];

const waitsForSpikes: DialogueTree = [
    player => [Mood.happy, `Hello!`],
    tenzing => [Mood.neutral, `Has Dunstan added spikes to my climbing boots yet?`],
    player => [Mood.sad, `No, not yet.`],
    tenzing => [
        Mood.neutral,
        `Well, when he has, bring the boots to me with ten loaves of bread and ten cooked trout. I have to prepare for the winter, after all.`,
    ],
];

const takesAll = (player: Player, itemKey: string, amount: number): void => {
    for (let taken = 0; taken < amount; taken++) {
        takeOne(player, itemKey);
    }
};

const MAP_GIVEN = 'Tenzing has given you a map of the secret way!';
const showsTheWay = (player: Player): DialogueTree => [
    player => [Mood.neutral, `You said you would show me the secret way to Death Plateau?`],
    tenzing => [Mood.happy, `Yes, of course! I drew up a map in case I ever needed to use it again.`],
    execute(() => {
        if (wayUpOf(player) === WayUp.gaveSupplies) {
            comesFrom(player, WayUp.gaveSupplies, WayUp.hasMap);
            gives(player, SECRET_WAY_MAP, MAP_GIVEN);
        }
    }),
    item => [SECRET_WAY_MAP, MAP_GIVEN, HALF_LOW_IN_BOX],
    tenzing => [Mood.neutral, `I don't think the Trolls have found the secret way yet, if they had I would've been attacked by now.`],
    player => [Mood.neutral, `OK thanks but I think I'd better check the path. I don't want to send the Imperial Guards to their death!`],
    tenzing => [Mood.neutral, `You are wise for one so young.`],
];

const wantsHisThings = (player: Player): DialogueTree => {
    if (!owns(player, CLIMBING_BOOTS) && !owns(player, SPIKED_BOOTS)) {
        return [
            player => [Mood.neutral, `I've lost the climbing boots.`],
            tenzing => [Mood.angry, `These are expensive, do not lose another pair!`],
            execute(() => {
                if (!owns(player, CLIMBING_BOOTS)) {
                    gives(player, CLIMBING_BOOTS, 'Tenzing has given you some climbing boots.');
                }
            }),
            item => [CLIMBING_BOOTS, `Tenzing has given you some climbing boots.`, LOW_IN_BOX],
        ];
    }
    const lacks = [
        carries(player, SPIKED_BOOTS) ? '' : ' Spiked boots.',
        carries(player, BREAD, LOAVES) ? '' : ' Ten loaves of bread.',
        carries(player, TROUT, FISH) ? '' : ' Ten cooked trout.',
    ].join('');
    if (lacks) {
        return [player => [Mood.neutral, `I don't have the:${lacks}`]];
    }
    comesFrom(player, WayUp.gaveCertificate, WayUp.gaveSupplies);
    takesAll(player, TROUT, FISH);
    takesAll(player, BREAD, LOAVES);
    takeOne(player, SPIKED_BOOTS);
    player.sendMessage('You give Tenzing the Spiked boots.');
    player.sendMessage('You give Tenzing the loaves of bread and the cooked trout.');
    return [
        item => [SPIKED_BOOTS, `You give Tenzing the Spiked boots.`, LOW_IN_BOX],
        items => [TROUT, BREAD, `You give Tenzing the loaves of bread and the cooked trout.`],
        tenzing => [Mood.happy, `Thank you very much traveller. I'm now ready for the winter!`],
        leadTo(showsTheWay),
    ];
};

const pointsTheWay = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello Tenzing!`],
    tenzing => [Mood.happy, `Hello again traveller. What can I do for you?`],
    ...(owns(player, SECRET_WAY_MAP)
        ? [
              options => [
                  `I'm lost!`,
                  [
                      player => [Mood.confused, `I'm lost!`],
                      tenzing => [Mood.neutral, `To get back to Burthorpe follow the path going east.`],
                      ...(wayUpOf(player) === WayUp.hasMap
                          ? [
                                tenzing => [
                                    Mood.confused,
                                    `I thought you were going to investigate the secret way to Death Plateau? Use the back door to my hut, hop over the stile and follow that path.`,
                                ],
                            ]
                          : []),
                      player => [Mood.happy, `Oh yes, of course! Thanks!`],
                  ],
                  `Nothing, thanks.`,
                  [player => [Mood.neutral, `Nothing, thanks.`], tenzing => [Mood.neutral, `Go in peace traveller.`]],
              ],
          ]
        : [
              player => [Mood.neutral, `I've lost the secret way map.`],
              tenzing => [Mood.neutral, `Never mind. I'll quickly draw you another one.`],
              execute(() => {
                  if (!owns(player, SECRET_WAY_MAP)) {
                      gives(player, SECRET_WAY_MAP, MAP_GIVEN);
                  }
              }),
              item => [SECRET_WAY_MAP, MAP_GIVEN, HALF_LOW_IN_BOX],
          ]),
];

const says = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return keepsShop();
    }
    switch (wayUpOf(player)) {
        case WayUp.heardOfSherpa:
            return isAsked(player);
        case WayUp.metTenzing:
        case WayUp.metDunstan:
        case WayUp.hasCertificate:
            return waitsForSpikes;
        case WayUp.gaveCertificate:
            return [
                player => [Mood.happy, `Hello!`],
                tenzing => [Mood.neutral, `Have you brought me the items I asked for?`],
                leadTo(wantsHisThings),
            ];
        case WayUp.gaveSupplies:
            return [
                player => [Mood.happy, `Hello!`],
                tenzing => [Mood.happy, `Hello traveller. Thanks again for the food and boots.`],
                leadTo(showsTheWay),
            ];
        case WayUp.hasMap:
        case WayUp.walked:
            return pointsTheWay(player);
        default:
            return [];
    }
};

export const talkToTenzing: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'tenzing' }], says(player));
};
