import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { HAS_NOT_SEEN_HIM, asksForAvan } from '@plugins/quests/family-crest/asked-of-avan';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The silk trader at Al Kharid's market. His talk is the OSRS wiki's Transcript:Silk trader (rev 14994666), standard
 * dialogue, which Lost City 377's silk_trader.rs2 (289's) matches line for line: silk for 3 gp, or 2 gp after a
 * haggle. The moods and the item box are silk_trader.rs2's.
 */
const SILK = 'rs:silk';

/** Buys one silk at the price, or says the player can't. */
const buy = async (player: Player, participants: Parameters<typeof dialogue>[0], price: number): Promise<void> => {
    if (coinsHeld(player) < price) {
        await dialogue(participants, [
            player => [Mood.sad, `Oh dear. I don't have enough money.`],
            trader => [Mood.angry, `Well, come back when you do have some money!`],
        ]);
        return;
    }
    await dialogue(participants, [item => [SILK, `You buy some silk for ${price} gp.`]]);
    payCoins(player, price);
    giveOrDrop(player, { itemId: gameId(SILK), amount: 1 });
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'trader' }];
    let price: number | null = null;
    await dialogue(participants, [
        trader => [Mood.neutral, `Do you want to buy any fine silks?`],
        options => [
            `How much are they?`,
            [
                player => [Mood.neutral, `How much are they?`],
                trader => [Mood.neutral, `3 gp.`],
                options => [
                    `No. That's too much for me.`,
                    [
                        player => [Mood.neutral, `No. That's too much for me.`],
                        trader => [Mood.quiz, `2 gp and that's as low as I'll go.`],
                        trader => [
                            Mood.sad,
                            `I'm not selling it for any less. You'll probably go and sell it in Varrock for a profit, anyway.`,
                        ],
                        options => [
                            `2 gp sounds good.`,
                            [player => [Mood.neutral, `2 gp sounds good.`], execute(() => (price = 2))],
                            `No, really. I don't want it.`,
                            [
                                player => [Mood.neutral, `No, really. I don't want it.`],
                                trader => [Mood.neutral, `Okay, but that's the best price you're going to get.`],
                            ],
                        ],
                    ],
                    `Okay, that sounds good.`,
                    [player => [Mood.neutral, `Okay, that sounds good.`], execute(() => (price = 3))],
                ],
            ],
            `No. Silk doesn't suit me.`,
            [player => [Mood.neutral, `No. Silk doesn't suit me.`]],
            ...asksForAvan(player, [trader => [Mood.neutral, HAS_NOT_SEEN_HIM]]),
        ],
    ]);
    if (price !== null) {
        await buy(player, participants, price);
    }
};

export default {
    pluginId: 'rs:silk_trader',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:silk_trader', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
