import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import { takeItems } from '@plugins/travel/fare';

/**
 * The silk merchant of East Ardougne's market (574), who buys silk. To a player with none: "I buy silk. If you get any
 * silk to sell bring it here.", on a 2007 capture (ardysilkseller.gif, archived from runescape.salmoneus.net). To a
 * player carrying silk, the haggle of Lost City 377's silk_merchant.rs2 (289's), which the OSRS wiki's
 * Transcript:Silk merchant (rev 15284219, created 2023) matches but for "fine silk from far away"; research NS-37 found
 * "from Al-Kharid" in Lost City, 2009scape's older code and the RuneScape wiki's transcript, so that line is theirs.
 * The price agreed is paid for every piece of silk the player carries. Noted silk is not silk to him (the script counts
 * silk only); the transcript's lines for noted silk are not in any earlier source. The moods are the script's. A
 * player he remembers robbing his stall gets his alarm instead (silk_merchant.rs2's stall_owner_alert_guards, thieving's
 * stall-memory).
 */
const SILK = gameId('rs:silk');

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    if (await stallOwnerCatchesThief(player, npc)) {
        return;
    }
    const participants = [player, { npc, key: 'merchant' }];
    if (!player.inventory.has(SILK)) {
        await dialogue(participants, [merchant => [Mood.happy, `I buy silk. If you get any silk to sell bring it here.`]]);
        return;
    }
    let price = 0;
    const sell = (each: number) => execute(() => (price = each));
    const notEnough: DialogueTree = [player => [Mood.neutral, `No, that is not enough.`]];
    await dialogue(participants, [
        player => [Mood.neutral, `Hello. I have some fine silk from Al-Kharid to sell to you.`],
        merchant => [Mood.quiz, `Ah I may be interested in that. What sort of price were you looking at per piece of silk?`],
        options => [
            `20 coins.`,
            [player => [Mood.neutral, `20 coins.`], merchant => [Mood.happy, `Ok suits me.`], sell(20)],
            `80 coins.`,
            [
                player => [Mood.neutral, `80 coins.`],
                merchant => [Mood.shock, `80 coins? That's a bit steep! How about 40 coins?`],
                options => [
                    `Ok, 40 sounds good.`,
                    [player => [Mood.neutral, `Ok, 40 sounds good.`], sell(40)],
                    `50 and that's my final price.`,
                    [player => [Mood.neutral, `50, and that's my final price.`], merchant => [Mood.happy, `Done.`], sell(50)],
                    `No, that is not enough.`,
                    notEnough,
                ],
            ],
            `120 coins.`,
            [
                player => [Mood.neutral, `120 coins.`],
                merchant => [Mood.neutral, `You'll never get that much for it. I'll be generous and give you 50 for it.`],
                options => [
                    `Ok, I guess 50 will do.`,
                    [player => [Mood.neutral, `Ok, I guess 50 will do.`], sell(50)],
                    `I'll give it to you for 60.`,
                    [
                        player => [Mood.neutral, `I'll give it to you for 60.`],
                        merchant => [Mood.neutral, `You drive a hard bargain, but I guess that will have to do.`],
                        sell(60),
                    ],
                    `No, that is not enough.`,
                    notEnough,
                ],
            ],
            `200 coins.`,
            [
                player => [Mood.neutral, `200 coins.`],
                merchant => [Mood.angry, `Don't be ridiculous! That is far too much. You insult me with that price.`],
            ],
        ],
    ]);
    if (price > 0) {
        const pieces = takeItems(player, SILK, player.inventory.amount(SILK));
        giveOrDrop(player, { itemId: gameId('rs:coins'), amount: price * pieces });
    }
};

export default {
    pluginId: 'rs:silk_merchant',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:silk_merchant',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
