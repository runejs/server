import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The bartender of the Dead Man's Chest, Brimhaven (735). No OSRS transcript records him, so his talk is Lost City
 * 377's bartender.rs2 (289's), moods and all: grog for three coins, Karamjan rum for 27. The script checks for three
 * coins before the rum and then takes 27 (2004scape's copy has the same slip, 2009scape's takes 27); a player short of
 * the 27 he asks for is told so. Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts).
 */
interface Drink {
    item: string;
    price: number;
    bought: string;
}

const GROG: Drink = { item: 'rs:grog', price: 3, bought: 'You buy a pint of Grog.' };
const RUM: Drink = { item: 'rs:karamjan_rum', price: 27, bought: 'You buy a bottle of rum.' };

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let drink: Drink | null = null;
    await dialogue(participants, [
        bartender => [Mood.laugh, `Yohoho me hearty what would you like to drink?`],
        options => [
            `Nothing, thank you.`,
            [player => [Mood.neutral, `Nothing, thank you.`]],
            `A pint of Grog please.`,
            [
                player => [Mood.happy, `A pint of Grog please.`],
                bartender => [Mood.happy, `One grog coming right up, that'll be three coins.`],
                execute(() => (drink = GROG)),
            ],
            `A bottle of rum please.`,
            [
                player => [Mood.happy, `A bottle of rum please.`],
                bartender => [Mood.happy, `That'll be 27 coins.`],
                execute(() => (drink = RUM)),
            ],
            ...extra.options,
        ],
    ]);
    await extra.follow();
    if (drink) {
        await buy(player, participants, drink);
    }
};

const buy = async (player: Player, participants: Parameters<typeof dialogue>[0], drink: Drink): Promise<void> => {
    if (coinsHeld(player) < drink.price) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear. I don't seem to have enough money.`]]);
        return;
    }
    payCoins(player, drink.price);
    giveOrDrop(player, { itemId: gameId(drink.item), amount: 1 });
    player.sendMessage(drink.bought);
};

export default {
    pluginId: 'rs:brimhaven_bartender',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bartender:735',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
