import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Lumbridge General Store's keeper. His talk is the OSRS wiki's Transcript:Shop keeper (Lumbridge) (rev 14306032),
 * standard dialogue: "Yes please. What are you selling?" opens the shop at once. Lost City 377's generalshop.rs2 is
 * 289's (its player line and "Take a look." before the shop are what its authors believe classic had; the order of
 * sources puts the transcript first, and the question is on the review's needs-source list). The keeper's mood is
 * generalshop.rs2's.
 */
const openShop = (player: Player): void => {
    findShop('rs:lumbridge_general_store')?.open(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            keeper => [Mood.happy, `Can I help you at all?`],
            options => [
                `Yes please. What are you selling?`,
                [execute(() => (shop = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (shop) {
        openShop(player);
    }
};

export default {
    pluginId: 'rs:lumbridge_general_store',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:lumbridge_shop_keeper',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:lumbridge_shop_keeper',
            options: 'trade',
            walkTo: true,
            handler: ({ player }) => openShop(player),
        },
    ],
};
