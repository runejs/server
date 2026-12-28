import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { fremennikName } from '@plugins/quests/the-fremennik-trials/stages';
import { prospect } from '@plugins/skills/mining/prospecting.plugin';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import { payCoins } from '@plugins/travel/fare';
import { openShopOf } from '../shops/shops.plugin';
import { type TalkHook, plainTalk } from '../talk/plain-talk';
import { oneOf } from './one-of';

/**
 * The people of Miscellania and Etceteria to a Fremennik who has not begun Throne of Miscellania: the longship takes one there as soon as
 * The Fremennik Trials are done. Lost City 289's area_miscellania and quest_misc; Old School's transcripts have the same words.
 *
 * Miscellania's own look at a player by how well the kingdom thinks of them (`man_misc_mesanim`), and it begins to think a quarter well of
 * whoever sets foot there: shifty. Etceteria's care for no such thing.
 *
 * UNVERIFIED (FT-36): the scale is Lost City's; Old School's wiki knows that they look annoyed with who is little liked. A recording or a film
 * of a player there before the quest would settle it.
 */
const OF_A_STRANGER = Mood.shifty;
const sirOrMadam = (player: Player): string => (player.appearance.gender === 0 ? 'Sir' : 'Madam');
const has = (player: Player, coins: number): boolean => player.inventory.amount(gameId('rs:coins')) >= coins;
const PRICE = 15;

const ABOUT_ETCETERIA: DialogueTree[] = [
    [
        player => [Mood.neutral, `Can you tell me anything about the castle?`],
        npc => [Mood.neutral, `There aren't many guards in it.`],
        npc => [Mood.neutral, `We don't have an army, you see.`],
    ],
    [player => [Mood.neutral, `How's the weather doing?`], npc => [Mood.neutral, `Could be better.`]],
    [
        player => [Mood.neutral, `How's life in Etceteria?`],
        npc => [Mood.neutral, `*sigh* Times are tough.`],
        npc => [Mood.happy, `Though they're getting better.`],
    ],
    [
        player => [Mood.neutral, `What's it like being an Etceterian?`],
        npc => [Mood.neutral, `Fairly pleasant, though it gets cold in the winter.`],
    ],
    [player => [Mood.neutral, `Nice town you have here.`], npc => [Mood.neutral, `Thank you.`]],
];

/** Four who do not turn from their work to answer (`~chatnpcnoturn`). */
const atWork = (worker: string, talk: DialogueTree | ((player: Player) => DialogueTree)): TalkHook => ({
    ...plainTalk(worker, []),
    handler: async ({ player, npc }) => {
        await dialogue([player, { npc, key: 'npc', minds: 'no' }], typeof talk === 'function' ? talk(player) : talk);
    },
});
/** A keeper of a shop with a stall before it, who calls the guards on whoever has robbed that. */
const keepsShop = (keeper: string, greets: (player: Player) => DialogueTree): TalkHook => ({
    ...plainTalk(keeper, []),
    handler: async ({ player, npc }) => {
        if (await stallOwnerCatchesThief(player, npc)) {
            return;
        }
        if (await dialogue([player, { npc, key: 'npc' }], greets(player))) {
            openShopOf(player, npc);
        }
    },
});
/** What the two at work in the wood and by the rocks have in hand already, which is nobody else's: Lost City 289. */
const isTaken = (objectIds: string, options: string, line: string): PluginHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    first: true,
    handler: ({ player }) => player.sendMessage(line),
});
const COAL_ROCK = 2096;
const worksHere = (work: string): DialogueTree => [
    npc => [OF_A_STRANGER, `Hello.`],
    player => [Mood.happy, `Good day. What are you doing?`],
    npc => [OF_A_STRANGER, work],
    player => [Mood.happy, `Good luck with that.`],
    npc => [Mood.happy, `Thanks.`],
];

const sellsFlowers = (seller: Player): DialogueTree => [
    npc => [OF_A_STRANGER, `Hello.`],
    player => [Mood.happy, `Good day. What are you doing?`],
    npc => [OF_A_STRANGER, `I'm selling flowers, 15gp for three. Would you like some?`],
    ...(has(seller, PRICE)
        ? [
              options => [
                  `Yes, please.`,
                  [
                      player => [Mood.neutral, `Yes, please.`],
                      npc => [Mood.happy, `Thank you! Here you go.`],
                      execute(() => {
                          payCoins(seller, PRICE);
                          giveOrDrop(seller, { itemId: gameId('rs:flowers:2472'), amount: 1 });
                      }),
                  ],
                  `No, thank you.`,
                  [player => [Mood.neutral, `No, thank you.`]],
              ],
          ]
        : [player => [Mood.sad, `I don't have enough money.`]]),
];

const gunnhild = (buyer: Player): DialogueTree => {
    const buys = (tool: string, asked: string): DialogueTree => [
        player => [Mood.neutral, asked],
        ...(has(buyer, PRICE)
            ? [
                  execute(() => {
                      payCoins(buyer, PRICE);
                      giveOrDrop(buyer, { itemId: gameId(tool), amount: 1 });
                  }),
                  npc => [Mood.neutral, `Thank you! Here you go.`],
              ]
            : [player => [Mood.sad, `Oh, I'm sorry, I don't have enough money.`]]),
    ];
    const RAKE = `I'd like a rake, please.`;
    const SICKLE = `I'd like an iron sickle, please.`;
    const NOTHING = `No, thank you.`;
    const declines: DialogueTree = [player => [Mood.neutral, NOTHING]];
    return [
        npc => [OF_A_STRANGER, `Hello.`],
        player => [Mood.happy, `Good day. What are you doing?`],
        npc => [OF_A_STRANGER, `I'm weeding this herb garden. It's hard work! I also sell a few gardening supplies.`],
        options => [
            `Good luck with that.`,
            [player => [Mood.happy, `Good luck with that.`], npc => [OF_A_STRANGER, `Thanks.`]],
            `What do you have for sale?`,
            [
                player => [Mood.quiz, `What do you have for sale?`],
                npc => [OF_A_STRANGER, `At the moment I'm selling garden rakes and iron sickles. They're 15gp each, if you'd like one?`],
                options => [
                    RAKE,
                    buys('rs:rake', RAKE),
                    SICKLE,
                    buys('rs:iron_sickle', SICKLE),
                    NOTHING,
                    declines,
                    `What are iron sickles for?`,
                    [
                        player => [Mood.quiz, `What are iron sickles for?`],
                        npc => [OF_A_STRANGER, `I can't think of anything just now. But you can buy one if you like!`],
                        options => [SICKLE, buys('rs:iron_sickle', SICKLE), NOTHING, declines],
                    ],
                ],
            ],
        ],
    ];
};

/** Only a member of the Heroes' Guild gets past him, and Heroes' Quest is not built: his word for everybody else. */
const halts = (stranger: Player): DialogueTree => [
    npc => [Mood.neutral, `Halt! Who goes there?`],
    player => [Mood.neutral, `My name is ${fremennikName(stranger)}, will you not let me through?`],
    npc => [Mood.neutral, `I'm afraid the King won't give an audience to anyone except a worthy hero.`],
    npc => [Mood.neutral, `If you become a member of the Heroes' Guild, he will definitely grant you an audience.`],
];
const DOOR_GUARD = 'rs:guard:1374';
const HEARS_THE_DOOR = 4;
const THRONE_ROOM_DOOR = 'rs:object/4672';
const opensThroneRoom = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const guard = npcNear(player, DOOR_GUARD, HEARS_THE_DOOR);
    if (guard) {
        await dialogue([player, { npc: guard, key: 'npc' }], halts(player));
    }
};

const QUEEN_SIGRID: DialogueTree = [
    npc => [Mood.bored, `Hello.`],
    player => [Mood.confused, `Er...Hello, Your Majesty.`],
    npc => [
        Mood.bored,
        `Have you come for a particular reason? I am a busy Queen, you know. I had to attend the opening of a new orphanage this morning.`,
    ],
    player => [Mood.happy, `Yes, I...`],
    npc => [
        Mood.neutral,
        `And this afternoon I shall be receiving the Embassador of Karamja and accompanying him on his week-long tour of Etceteria.`,
    ],
    player => [Mood.confused, `Er, I...`],
    npc => [Mood.happy, `Then this evening we shall be putting on a grand ball! All of the kingdom's nobility will be present!`],
    player => [Mood.neutral, `If I m...`],
    npc => [
        Mood.sad,
        `Oh, who am I kidding...nothing ever happens here. I always wanted to be a princess when I was a girl. If I'd been told it would be like this, I wouldn't have bothered.`,
    ],
    player => [Mood.angry, `Your Majesty!`],
    npc => [Mood.quiz, `Yes? Did you want something?`],
    player => [Mood.neutral, `...actually, no.`],
];

export default {
    pluginId: 'rs:before_throne_of_miscellania',
    hooks: [
        plainTalk(
            [
                'rs:ragnar',
                'rs:einar',
                'rs:alrik',
                'rs:broddi',
                'rs:ragnvald',
                'rs:thorhild',
                'rs:halla',
                'rs:rannveig',
                'rs:thora',
                'rs:valgerd',
                'rs:skraeling:1389',
                'rs:skraeling:1391',
            ],
            [player => [Mood.neutral, `Hello.`], npc => [OF_A_STRANGER, `Good day.`]],
        ),
        plainTalk(['rs:skraeling', 'rs:skraeling:1368'], [player => [Mood.neutral, `Hello.`], npc => [Mood.neutral, `Good day.`]]),
        plainTalk(['rs:arnor', 'rs:haming', 'rs:helga', 'rs:matilda', 'rs:ashild'], () => [
            player => [Mood.neutral, `Excuse me...`],
            npc => [Mood.neutral, `Yes?`],
            ...oneOf(ABOUT_ETCETERIA),
        ]),
        atWork('rs:lumberjack_leif', worksHere(`I'm cutting down maple trees for their wood. It's a living.`)),
        atWork('rs:miner_magnus', worksHere(`I'm mining coal. It's pretty tough going.`)),
        isTaken('rs:object/4674', 'chop down', 'Lumberjack Leif is already chopping that down.'),
        isTaken('rs:object/4676', 'mine', 'Miner Magnus is already mining that.'),
        {
            type: 'object_interaction',
            objectIds: 'rs:object/4676',
            options: 'prospect',
            walkTo: true,
            handler: action => prospect({ ...action, object: { ...action.object, objectId: COAL_ROCK } }),
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2995',
            options: 'open',
            walkTo: true,
            handler: ({ player }) => {
                player.sendMessage('The chest is locked.');
                player.playSound('rs:sound/locked');
            },
        },
        atWork('rs:fisherman_frodi', [
            npc => [OF_A_STRANGER, `Hello.`],
            player => [Mood.happy, `Good day. What are you doing?`],
            npc => [OF_A_STRANGER, `I'm painting my toenails... what's it look like I'm doing? Silly outsider...`],
            player => [Mood.happy, `Erm, good luck with that.`],
            npc => [OF_A_STRANGER, `Thanks.`],
        ]),
        plainTalk('rs:flower_girl', sellsFlowers),
        atWork('rs:gardener_gunnhild', gunnhild),
        plainTalk('rs:derrik', player => [
            npc => [OF_A_STRANGER, `Good day, ${sirOrMadam(player)}. Can I help you with anything?`],
            options => [
                `Can I use your anvil?`,
                [player => [Mood.quiz, `Can I use your anvil?`], npc => [OF_A_STRANGER, `You may.`]],
                `Nothing, thanks.`,
                [player => [Mood.happy, `Nothing, thanks.`]],
            ],
        ]),
        keepsShop('rs:greengrocer:1394', player => [
            npc => [Mood.neutral, `Welcome, ${sirOrMadam(player)}. I sell only the finest and freshest vegetables!`],
        ]),
        keepsShop('rs:greengrocer', player => [
            npc => [Mood.neutral, `Hello ${fremennikName(player)}. You've come to the right place for yer greens!`],
        ]),
        keepsShop('rs:fishmonger:1393', player => [
            npc => [Mood.neutral, `Greetings, ${sirOrMadam(player)}. Get your fresh fish here!`],
            npc => [Mood.shifty, `I've heard that the Etceterian fish is stored in a cow shed.`],
        ]),
        keepsShop('rs:fishmonger', player => [
            npc => [Mood.neutral, `Welcome ${fremennikName(player)}. My fish is fresher than any in Miscellania!`],
        ]),
        // The castles. Behind the throne room's door nobody gets yet, and so to none of the three there
        plainTalk(DOOR_GUARD, halts),
        { type: 'object_interaction', objectIds: THRONE_ROOM_DOOR, options: 'open', walkTo: true, handler: opensThroneRoom },
        plainTalk('rs:queen_sigrid', QUEEN_SIGRID),
        plainTalk('rs:advisor_ghrim', player => [
            npc => [Mood.shifty, `Greetings, ${sirOrMadam(player)}.`],
            npc => [
                Mood.shifty,
                `The King needs someone to take over the rule of the Kingdom. If I were you, I should consider the position.`,
            ],
        ]),
        plainTalk(['rs:prince_brand', 'rs:princess_astrid'], player => [
            npc => [Mood.neutral, `Good day, ${sirOrMadam(player)}.`],
            player => [Mood.neutral, `Good day, Your Royal Highness.`],
        ]),
    ],
} satisfies ContentPlugin;
