import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { type OwnedHouse, giveHouse, houseOf } from './owned-house';
import { styles } from './styles';
import { towns } from './visits';

/**
 * The estate agents of Varrock, Falador, Ardougne and Seers' Village, who sell a player their house for 1,000 coins (Jagex, 31 May 2006; the manual,
 * article 2556, 1 November 2006). The sale is recorded word for word, a line a tick as it is clicked (OSRS, cap3275 ticks 26718 to 26730).
 *
 * UNVERIFIED (MF-118): the words are OSRS's, recorded and by its wiki's transcript (which has the rest); of the sawmills only the one that was there in
 * 2006 is named; the moods are ours. A film of 2006-07 of an agent spoken to would settle them.
 *
 * UNVERIFIED (MF-134): that the towns and the styles are lines of the chatbox, with their prices, over two pages: 2009scape's, as the 435 cache has no
 * screen for them; and that a style too high is refused as a town is. A film of 2006-07 of a house moved and redecorated would settle them.
 */
const PRICE = 1000;
const GUIDE = 'rs:construction_guide';

const ABOUT_HOUSES: DialogueTree = [
    player => [Mood.quiz, `Tell me about houses!`],
    agent => [
        Mood.happy,
        `It all came out of the wizards' experiments. They found a way to fold space, so that they could pack many acres of land into an area only a foot across.`,
    ],
    agent => [
        Mood.happy,
        `They created several folded-space regions across Gielinor. Each one contains hundreds of small plots where people can build houses.`,
    ],
    player => [Mood.happy, `Ah, so that's how everyone can have a house without them cluttering up the world!`],
    agent => [
        Mood.happy,
        `Quite. The wizards didn't want to get bogged down in the business side of things so they hired me to sell the houses.`,
    ],
    agent => [Mood.happy, `There are various other people across Gielinor who can help you furnish your house.`],
    agent => [Mood.happy, `You should start by buying planks from the sawmill operator in north-east Varrock.`],
];

/** The house for the coins, in one step. The book comes after it, and lies on the floor if the pack is full. */
const buy = (player: Player): void => {
    payCoins(player, PRICE);
    giveHouse(player);
};

const sale = (player: Player): DialogueTree => [
    player => [Mood.quiz, `How can I get a house?`],
    agent => [
        Mood.neutral,
        `I can sell you a starting house in Rimmington for 1000 coins. As you increase your construction skill you will be able to have your house moved to other areas and redecorated in other styles.`,
    ],
    agent => [Mood.quiz, `Do you want to buy a starter house?`],
    options => [
        `Yes please!`,
        [
            player => [Mood.happy, `Yes please!`],
            ...(coinsHeld(player) < PRICE
                ? [
                      player => [Mood.sad, `I haven't got 1,000 coins on me.`],
                      agent => [Mood.neutral, `Well come back when you have it then.`],
                  ]
                : [
                      execute(() => buy(player)),
                      agent => [
                          Mood.neutral,
                          `Thank you. Go through the Rimmington house portal and you will find your house ready for you to start building in it.`,
                      ],
                      execute(() => giveOrDrop(player, { itemId: gameId(GUIDE), amount: 1 })),
                      agent => [Mood.neutral, `This book will help you to start building your house.`],
                  ]),
        ],
        `No thanks`,
        [
            player => [Mood.neutral, `No thanks.`],
            agent => [Mood.angry, `Well enjoy your player-owned cardboard box or wherever you're going to sleep tonight!`],
        ],
    ],
];

/** Another of the book, for an owner; not on the floor, and not a second. */
const guidebook = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Could I have a Construction guide book?`],
    ...(player.hasItemInInventory(GUIDE)
        ? [agent => [Mood.angry, `You've already got one!`]]
        : player.inventory.hasSpace()
          ? [agent => [Mood.neutral, `Certainly.`], execute(() => player.giveItem(GUIDE))]
          : [agent => [Mood.neutral, `Not until you free up some inventory space.`]]),
];

/** What the agent does to a house: a price, the level it takes, and what is said of it. */
interface Change {
    /** As the list has it, and as the player asks for it. */
    label: string;
    asked: string;
    needs: number;
    cost: number;
    tooLow: string;
    already: string;
    done: string;
    isSo: (house: OwnedHouse) => boolean;
    make: (house: OwnedHouse) => void;
}

const inGold = (amount: number): string => amount.toLocaleString('en-US');

const moves: Change[] = Object.entries(towns).map(([key, { name, needs, cost }]) => ({
    label: name,
    asked: `To ${name} please!`,
    needs,
    cost,
    tooLow: `I'm afraid you don't have a high enough Construction level to move there. You need to have level ${needs}.`,
    already: `Your house is already there!`,
    done: `Your house has been moved to ${name}.`,
    isSo: ({ town }) => town === key,
    make: house => (house.town = key),
}));

const looks: Change[] = Object.entries(styles).map(([key, { name, needs, cost }]) => ({
    label: name,
    asked: `${name} please!`,
    needs,
    cost,
    tooLow: `I'm afraid you don't have a high enough Construction level for that. You need to have level ${needs}.`,
    already: `Your house is already in that style!`,
    done: `Your house has been redecorated.`,
    isSo: ({ style }) => style === key,
    make: house => (house.style = key),
}));

/** The coins gone and the house changed: one step, so a save has both or neither. What the agent says of it. */
const change = (player: Player, { needs, cost, tooLow, already, done, isSo, make }: Change): string => {
    const house = houseOf(player)!;
    // What the player has learnt, not what they have drunk: a house stays as it is (2009scape)
    if (player.skills.getLevel('construction', true) < needs) {
        return tooLow;
    }
    if (isSo(house)) {
        return already;
    }
    if (coinsHeld(player) < cost) {
        return `Hmph. Come back when you have ${inGold(cost)} coins.`;
    }
    payCoins(player, cost);
    make(house);
    return done;
};

const FIRST_PAGE = 4;
/** Has the player choose a change from a list of two pages, and makes it. */
const offer = async (player: Player, npc: Npc, changes: Change[], asks: string, answers: string): Promise<void> => {
    let chosen: Change | null = null;
    let page = 0;
    const agent = { npc, key: 'agent' };
    await dialogue([player, agent], [player => [Mood.quiz, asks], agent => [Mood.quiz, answers]]);
    do {
        const next = 1 - page;
        const shown = page === 0 ? changes.slice(0, FIRST_PAGE) : changes.slice(FIRST_PAGE);
        page = -1;
        await dialogue(
            [player],
            [
                options => [
                    ...shown.flatMap((one): [string, DialogueTree] => [
                        `${one.label} (${inGold(one.cost)})`,
                        [execute(() => (chosen = one))],
                    ]),
                    next === 1 ? 'More...' : '...Previous',
                    [execute(() => (page = next))],
                ],
            ],
        );
    } while (page >= 0);
    const wish = chosen as Change | null;
    if (!wish) {
        return;
    }
    await dialogue([player], [player => [Mood.happy, wish.asked]]);
    const said = change(player, wish);
    await dialogue([player, agent], [agent => [Mood.neutral, said]]);
};

// Less its teleports, a later perk
const THE_CAPE: DialogueTree = [
    player => [Mood.quiz, `Tell me about that skillcape you're wearing.`],
    agent => [
        Mood.happy,
        `As you may know, skillcapes are only available to masters in a skill. I have spent my entire life building houses and now I spend my time selling them! As a sign of my abilities I wear this Skillcape of Construction.`,
    ],
    agent => [
        Mood.happy,
        `If you ever have enough skill to build a demonic throne, come and talk to me and I'll sell you a skillcape like mine.`,
    ],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let pays = false;
    let wants: 'move' | 'redecorate' | null = null;
    const theSale: DialogueTree = [
        player => [Mood.quiz, `Can you sell me a Skillcape of Construction?`],
        agent => [Mood.happy, `Alright, that'll be 99000 coins, please. A small price to pay for such an illustrious cape!`],
        options => [
            `I'm not paying that!`,
            [
                player => [Mood.angry, `I'm not paying that!`],
                agent => [
                    Mood.neutral,
                    `Suit yourself. There are many other heroes who would love the opportunity to purchase one. You can find me here if you change your mind.`,
                ],
            ],
            `Certainly, that sounds fair.`,
            [player => [Mood.happy, `Certainly, that sounds fair.`], execute(() => (pays = true))],
        ],
    ];
    const cape: [string, DialogueTree] = isMaster(player, 'construction')
        ? [`Can you sell me a Skillcape of Construction?`, theSale]
        : [`Tell me about that skillcape you're wearing.`, THE_CAPE];
    await dialogue(
        [player, { npc, key: 'agent' }],
        [
            agent => [Mood.neutral, `Hello. Welcome to the Gielinor Housing Agency! What can I do for you?`],
            options =>
                houseOf(player)
                    ? [
                          `Can you move my house please?`,
                          [execute(() => (wants = 'move'))],
                          `Can you redecorate my house please?`,
                          [execute(() => (wants = 'redecorate'))],
                          `Could I have a Construction guide book?`,
                          guidebook(player),
                          `Tell me about houses!`,
                          ABOUT_HOUSES,
                          ...cape,
                      ]
                    : [`How can I get a house?`, sale(player), `Tell me about houses!`, ABOUT_HOUSES],
        ],
    );
    const wanted = wants as 'move' | 'redecorate' | null;
    if (wanted === 'move') {
        await offer(player, npc, moves, `Can you move my house please?`, `Certainly. Where would you like it moved to?`);
    } else if (wanted === 'redecorate') {
        const answer = `Certainly. My magic can rebuild the house in a completely new style! What style would you like?`;
        await offer(player, npc, looks, `Can you redecorate my house please?`, answer);
    }
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'construction',
            hood: 'rs:construction_hood',
            farewell: `Excellent! Wear that cape with pride my friend.`,
        });
    }
};

export default {
    pluginId: 'rs:estate_agent',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:estate_agent',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
} satisfies ContentPlugin;
