import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Alfonse the waiter of the Shrimp and Parrot, Brimhaven (793). His talk is the OSRS wiki's Transcript:Alfonse the waiter
 * (rev 15032731): "sir" or "madam" by the player (Lost City 377's alfonse_the_waiter.rs2, 289's, has "sir"), the shop
 * on "Yes please.", and the question about his karambwan, which came with Tai Bwo Wannai Trio (Sep 2004) and is in
 * 2009scape too (research NS-35); the script, older, lacks it, so those lines take the neutral face (needs-source). The
 * other moods are the script's. Not here: Heroes' Quest's gherkins. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    const title = player.appearance.gender === 0 ? 'sir' : 'madam';
    await dialogue(
        [player, { npc, key: 'alfonse' }],
        [
            alfonse => [Mood.neutral, `Welcome to the Shrimp and Parrot. Would you like to order, ${title}?`],
            options => [
                `Yes please.`,
                [player => [Mood.neutral, `Yes please.`], execute(() => (shop = true))],
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`]],
                // UNVERIFIED (MT-1): no source has a face for the karambwan talk; it is neutral. A recording would settle it.
                `Where do you get your Karambwan from?`,
                [
                    player => [Mood.neutral, `Where do you get your Karambwan from?`],
                    alfonse => [
                        Mood.neutral,
                        `We buy directly off Lubufu, a local fisherman. He seems to have a monopoly over Karambwan sale.`,
                    ],
                    options => [
                        `Where can I find Lubufu?`,
                        [
                            player => [Mood.neutral, `Where can I find Lubufu?`],
                            alfonse => [Mood.neutral, `He is usually working just to the south of the town.`],
                            player => [Mood.neutral, `Thanks.`],
                        ],
                        `How does he manage a monopoly?`,
                        [
                            player => [Mood.neutral, `How does he manage a monopoly?`],
                            alfonse => [Mood.neutral, `Simple - nobody else knows how to catch Karambwan. It is a closely guarded secret.`],
                            player => [Mood.neutral, `Thanks.`],
                        ],
                    ],
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/fishrestaurant')?.open(player);
    }
};

export default {
    pluginId: 'rs:alfonse_the_waiter',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:alfonse_the_waiter',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
