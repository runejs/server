import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Ranael of Ranael's Super Skirt Store, Al Kharid. Her talk is the OSRS wiki's Transcript:Ranael (rev 15131622),
 * standard dialogue: "Yes please." opens the shop at once (Lost City 377's ranael.rs2, 289's, has a player line first).
 * The moods are ranael.rs2's. Later in the transcript and not here: her treasure trail lines and the Al Kharid flyer.
 */
const openShop = (player: Player): void => {
    findShop('rs:ranaels_skirt_store')?.open(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'ranael' }],
        [
            ranael => [Mood.neutral, `Do you want to buy any armoured skirts? Designed especially for ladies who like to fight.`],
            options => [
                `Yes please.`,
                [execute(() => (shop = true))],
                `No thank you, that's not my scene.`,
                [player => [Mood.neutral, `No thank you, that's not my scene.`]],
            ],
        ],
    );
    if (shop) {
        openShop(player);
    }
};

export default {
    pluginId: 'rs:ranael_super_skirt',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:alkharid_ranael',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
        { type: 'npc_interaction', npcs: 'rs:alkharid_ranael', options: 'trade', walkTo: true, handler: ({ player }) => openShop(player) },
    ],
};
