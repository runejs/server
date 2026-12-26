import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem, findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';

/**
 * Romily Weaklax, the pie baker in the Cooks' Guild since 20 Feb 2006: his shop, and the pies he asks players to bake. The
 * words are the OSRS wiki's Transcript:Romily Weaklax (rev 14305748). He asks for 4 to 28 of a pie the player has the
 * Cooking level for (the wiki, and Mod Ash, 31 Aug 2020). For each he pays a quarter over its value: that gives all nine
 * of the OSRS wiki's rewards from the 435 cache's values. Trade is the shops plugin's.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;
const SHOP = 'rs:shop/shop_pies';
const FEWEST = 4;
const MOST = 28;
const PAYS = 1.25;

/** What he may ask for, by what he calls it, and the Cooking level it bakes at. */
const PIES: Record<string, { item: string; level: number }> = {
    Redberry: { item: 'rs:redberry_pie:0', level: 10 },
    Meat: { item: 'rs:meat_pie:0', level: 20 },
    Mud: { item: 'rs:mud_pie', level: 29 },
    Apple: { item: 'rs:apple_pie:0', level: 30 },
    Garden: { item: 'rs:garden_pie:0', level: 34 },
    Fish: { item: 'rs:fish_pie:0', level: 47 },
    Admiral: { item: 'rs:admiral_pie:0', level: 70 },
    Wild: { item: 'rs:wild_pie:0', level: 85 },
    Summer: { item: 'rs:summer_pie:0', level: 95 },
};

interface Errand {
    pie: string;
    left: number;
}

const errandOf = (player: Player): Errand | undefined => player.savedMetadata.pieErrand as Errand | undefined;

/** Something he can ask this player for; none below the redberry pie's level, who cannot be in the guild. */
const newErrand = (player: Player): Errand | null => {
    const pies = Object.keys(PIES).filter(pie => player.skills.cooking.levelForExp >= PIES[pie].level);
    return pies.length > 0 ? { pie: pies[randomBetween(0, pies.length - 1)], left: randomBetween(FEWEST, MOST) } : null;
};

/** Takes the pies asked for that the player has with them, pays for them, and says how it stands. */
const deliver = (player: Player, { pie, left }: Errand): string => {
    const { item } = PIES[pie];
    const brought = takeItems(player, gameId(item), left);
    if (brought === 0) {
        return `Doesn't look like you have any of the ${left} ${pie} Pies I requested.`;
    }
    giveOrDrop(player, { itemId: gameId('rs:coins'), amount: brought * Math.floor(findItem(item)!.value * PAYS) });
    if (brought < left) {
        player.savedMetadata.pieErrand = { pie, left: left - brought };
        return `Thank you, if you could bring me the other ${left - brought} that'd be great!`;
    }
    player.savedMetadata.pieErrand = undefined;
    return `Thank you very much!`;
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'romily' }];
    const errand = errandOf(player);
    const asked = errand ? null : newErrand(player);
    let next: 'shop' | 'deliver' | null = null;

    const help: unknown[] = asked
        ? [
              `Do you need any help?`,
              [
                  player => [face, `Do you need any help?`],
                  romily => [
                      face,
                      `Actually I could, you see I'm running out of stock and I don't have time to bake any more pies. Would you be willing to bake me some pies? I'll pay you well for them.`,
                  ],
                  options => [
                      `Sure, what do you need?`,
                      [
                          player => [face, `Sure, what do you need?`],
                          execute(() => (player.savedMetadata.pieErrand = asked)),
                          romily => [face, `Great, can you bake me ${asked.left} ${asked.pie} Pies please.`],
                      ],
                      `Sorry, I can't help you.`,
                      [player => [face, `Sorry, I can't help you.`]],
                  ],
              ] as DialogueTree,
          ]
        : [];
    const bringing: unknown[] = errand
        ? [`I've got those pies you wanted.`, [player => [face, `I've got those pies you wanted.`], execute(() => (next = 'deliver'))]]
        : [];
    await dialogue(participants, [
        romily => [face, `Hello and welcome to my pie shop, how can I help you?`],
        options => [
            `I'd like to buy some pies.`,
            [execute(() => (next = 'shop'))],
            ...help,
            ...bringing,
            `I'm good thanks.`,
            [player => [face, `I'm good thanks.`]],
        ],
    ]);
    if (next === 'shop') {
        findShop(SHOP)?.open(player);
    } else if (next === 'deliver' && errand) {
        const answer = deliver(player, errand);
        await dialogue(participants, [romily => [face, answer]]);
    }
};

export default {
    pluginId: 'rs:romily_weaklax',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:romily_weaklax',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
