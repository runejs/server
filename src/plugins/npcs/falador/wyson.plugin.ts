import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Wyson, the head gardener of Falador's park, who sells woad leaves: the OSRS wiki's Transcript:Wyson the gardener (rev
 * 15255921), standard dialogue. It has him since the Giant Mole came (7 March 2006), which Lost City 377's
 * wyson_the_gardener.rs2, 289's, has not; the moods of the lines they share and what he sells for what are its. Not
 * built: the mole, so nothing to trade for his birds' nests, and his treasure trail lines.
 */
const WOAD = 'rs:woad_leaf';
const FAIR = { coins: 15, leaves: 1 };
const GENEROUS = { coins: 20, leaves: 2 };

const buy = (player: Player, { coins, leaves }: typeof FAIR): void => {
    payCoins(player, coins);
    for (let leaf = 0; leaf < leaves; leaf++) {
        player.giveItem(WOAD);
    }
    // UNVERIFIED (WL-1): the line of the coins, and the one of a single leaf: Lost City 377's. The pair's is on a film of 7 October
    // 2006 (CZ0g7pr1-9g, 0:00), whose text has no line of coins above it; its picture there, or a film of one leaf, would settle it.
    player.sendMessage(`You give Wyson ${coins} coins.`);
    player.sendMessage(leaves > 1 ? 'Wyson gives you a pair of woad leaves.' : 'Wyson the gardener gives you a woad leaf.');
};

const tooLittle = (coins: number): DialogueTree => [
    player => [Mood.neutral, `How about ${coins} coins?`],
    wyson => [
        Mood.angry,
        `No no, that's far too little. Woad leaves are hard to get. I used to have plenty but someone kept stealing them off me.`,
    ],
];
const TOO_POOR: DialogueTree = [player => [Mood.sad, `I don't have enough coins to buy the leaves. I'll come back later.`]];

const affords = (player: Player, { coins }: typeof FAIR): boolean => coinsHeld(player) >= coins;

// UNVERIFIED (MT-15): the faces of what Lost City's older script has not: his greeting, the thanks, and all about the mole.
// They are neutral. A recording of his talk would settle them.
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'wyson' }],
        [
            wyson => [
                Mood.neutral,
                `I'm the head gardener around here. If you're looking for woad leaves, or if you need help with owt, I'm yer man.`,
            ],
            // The menu's title is on the same film (0:08). UNVERIFIED (WL-2): the choice in the middle, which the film's text does not have
            options =>
                titled(`What would you like to say?`, [
                    `Yes please, I need woad leaves.`,
                    [
                        player => [Mood.neutral, `Yes please, I need woad leaves.`],
                        wyson => [Mood.shifty, `How much are you willing to pay?`],
                        options => [
                            `How about 5 coins?`,
                            tooLittle(5),
                            `How about 10 coins?`,
                            tooLittle(10),
                            `How about 15 coins?`,
                            [
                                player => [Mood.neutral, `How about 15 coins?`],
                                wyson => [Mood.neutral, `Mmmm... okay, that sounds fair.`],
                                ...(affords(player, FAIR)
                                    ? [
                                          execute(() => buy(player, FAIR)),
                                          player => [Mood.neutral, `Thanks.`],
                                          wyson => [Mood.neutral, `I'll be around if you have any more gardening needs.`],
                                      ]
                                    : TOO_POOR),
                            ],
                            `How about 20 coins?`,
                            [
                                player => [Mood.neutral, `How about 20 coins?`],
                                wyson => [Mood.happy, `Okay, that's more than fair.`],
                                ...(affords(player, GENEROUS)
                                    ? [
                                          wyson => [Mood.happy, `Here, have two, you're a generous person.`],
                                          execute(() => buy(player, GENEROUS)),
                                          player => [Mood.neutral, `Thanks.`],
                                      ]
                                    : TOO_POOR),
                            ],
                        ],
                    ],
                    `How about ME helping YOU instead?`,
                    [
                        player => [Mood.neutral, `How about ME helping YOU instead?`],
                        wyson => [
                            Mood.neutral,
                            `That's a nice thing to say. I do need a hand, now you mention it. You see, there's some stupid mole digging up my lovely garden.`,
                        ],
                        player => [Mood.neutral, `A mole? Surely you've dealt with moles in the past?`],
                        wyson => [
                            Mood.neutral,
                            `Ah, well this is no ordinary mole! He's a big'un for sure. Ya see... I'm always relied upon to make the most of this 'ere garden - the faster and bigger I can grow plants the better!`,
                        ],
                        wyson => [
                            Mood.neutral,
                            `In my quest for perfection I looked into 'Malignius-Mortifer's-Super-Ultra-Flora-Growth-Potion'. It worked well on my plants, no doubt about it! But it had the same effect on a nearby mole. Ya can imagine the havoc he causes to my patches of sunflowers! Why, if any of the other gardeners knew about this mole, I'd be looking for a new job in no time!`,
                        ],
                        player => [Mood.neutral, `I see. What do you need me to do?`],
                        wyson => [
                            Mood.neutral,
                            `If ya are willing maybe yer wouldn't mind killing it for me? Take a spade and use it to shake up them mole hills. Be careful though, he really is big!`,
                        ],
                        player => [Mood.neutral, `Is there anything in this for me?`],
                        wyson => [
                            Mood.neutral,
                            `Well, if yer gets any mole skin or mole claws off 'un, I'd trade 'em for bird nests if ye brings 'em here to me.`,
                        ],
                        player => [Mood.neutral, `Right, I'll bear it in mind.`],
                    ],
                    `Sorry, but I'm not interested.`,
                    [player => [Mood.neutral, `Sorry, but I'm not interested.`], wyson => [Mood.neutral, `Fair enough.`]],
                ]),
        ],
    );
};

export default {
    pluginId: 'rs:wyson',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:wyson_the_gardener',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
} as ContentPlugin;
