import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The bartender of the Flying Horse Inn, East Ardougne (738). No OSRS transcript records him, so his talk is Lost City
 * 377's bartender.rs2 (289's), moods and all: beer for two coins. Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts).
 */
const BEER_PRICE = 2;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let buys = false;
    await dialogue(participants, [
        bartender => [Mood.quiz, `Would you like to buy a drink?`],
        player => [Mood.quiz, `What do you serve?`],
        bartender => [Mood.happy, `Beer!`],
        options => [
            `I'll have a beer then.`,
            [
                player => [Mood.happy, `I'll have a beer then.`],
                bartender => [Mood.happy, `Ok, that'll be two coins.`],
                execute(() => (buys = true)),
            ],
            `I'll not have anything then.`,
            [player => [Mood.neutral, `I'll not have anything then.`]],
            ...extra.options,
        ],
    ]);
    await extra.follow();
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < BEER_PRICE) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear. I don't seem to have enough money.`]]);
        return;
    }
    payCoins(player, BEER_PRICE);
    giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
    player.sendMessage(`You buy a pint of Beer.`);
};

export default {
    pluginId: 'rs:flying_horse_bartender',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bartender:738',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
