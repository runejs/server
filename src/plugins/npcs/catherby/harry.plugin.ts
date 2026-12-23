import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem, findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Harry of Harry's Fishing Shop, Catherby. His talk is the OSRS wiki's Transcript:Harry (rev 15255899): the shop opens
 * at once, and a player carrying a fishbowl of water (6668) or of water and seaweed (6669), which the 435 cache has, may
 * ask for a fish, buying a tiny net for 10 coins once the bowl has seaweed, or for fish food, getting an empty box.
 * Lost City 377's harry.rs2 (289's) has only the shop; its moods are kept for the greeting and the refusal, and the
 * fishbowl lines, which no script has, take the neutral face (needs-source). The aquarium is objects/aquarium.
 */
const NET_PRICE = 10;

const has = (player: Player, key: string): boolean => player.inventory.has(findItem(key)!.gameId);

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'harry' }];
    const bowl = has(player, 'rs:fishbowl:6669') ? 'seaweed' : has(player, 'rs:fishbowl:6668') ? 'water' : null;
    let next: 'shop' | 'net' | null = null;

    // UNVERIFIED (NS-36): no source has a face for any of the fishbowl talk; it is all neutral. A recording would settle it.
    const fishForBowl = [
        player => [Mood.neutral, `Can I get a fish for this bowl?`],
        ...(bowl === 'seaweed'
            ? [
                  harry => [Mood.neutral, `Yes you can!`],
                  harry => [
                      Mood.neutral,
                      `I can see that you have a nicely filled fishbowl there to use, and you can catch a fish from my aquarium if you want.`,
                  ],
                  harry => [Mood.neutral, `You will need a special net to do this though, and I sell them for 10 gold.`],
                  options => [
                      `I'll take it!`,
                      [player => [Mood.neutral, `I'll take it!`], execute(() => (next = 'net'))],
                      `No thanks, later maybe`,
                      [player => [Mood.neutral, `No thanks, later maybe.`]],
                  ],
              ]
            : [
                  harry => [Mood.neutral, `Sorry, you need to put some seaweed into the bowl first.`],
                  player => [Mood.neutral, `Seaweed?`],
                  harry => [Mood.neutral, `Yes, the fish seem to like it. Come and see me when you have put some in the bowl.`],
              ]),
    ];
    const fishFood = [
        player => [Mood.neutral, `Do you have any fishfood?`],
        harry => [Mood.neutral, `Sorry, I'm all out. I used up the last of it feeding the fish in the aquarium.`],
        harry => [
            Mood.neutral,
            `I have some empty boxes though, they have the ingredients written on the back. I'm sure if you pick up a pestle and mortar you will be able to make your own.`,
        ],
        execute(() => giveOrDrop(player, { itemId: gameId('rs:an_empty_box'), amount: 1 })),
        harry => [Mood.neutral, `Here. I can hardly charge you for an empty box.`],
    ];

    await dialogue(participants, [
        harry => [
            Mood.happy,
            `Welcome, you can buy fishing equipment at my store. We'll also give you a good price for any fish that you catch.`,
        ],
        options => [
            `Let's see what you've got then.`,
            [execute(() => (next = 'shop'))],
            ...(bowl ? [`Can I get a fish for this bowl?`, fishForBowl, `Do you have any fishfood?`, fishFood] : []),
            `Sorry, I'm not interested.`,
            [player => [Mood.neutral, `Sorry, I'm not interested.`]],
        ],
    ]);

    if (next === 'shop') {
        findShop('rs:shop/fishingshop2')?.open(player);
    } else if (next === 'net') {
        if (coinsHeld(player) < NET_PRICE) {
            await dialogue(participants, [
                harry => [Mood.neutral, `Well, I'll be happy to give you the net once you have the cash, but not before!`],
            ]);
            return;
        }
        payCoins(player, NET_PRICE);
        giveOrDrop(player, { itemId: gameId('rs:tiny_net'), amount: 1 });
        await dialogue(participants, [harry => [Mood.neutral, `Here you go!`]]);
    }
};

export default {
    pluginId: 'rs:harry',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:harry', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
