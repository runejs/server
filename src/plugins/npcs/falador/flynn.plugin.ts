import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Flynn of Flynn's Mace Market, Falador. His talk is the OSRS wiki's Transcript:Flynn (rev 14291869), standard
 * dialogue: "Well, I'll have a look, at least." opens the shop at once. Lost City 377's flynn.rs2 (289's) words it
 * "anyway" with a player line its own comment marks "not in OSRS". The moods are its. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'flynn' }],
        [
            flynn => [Mood.happy, `Hello. Do you want to buy or sell any maces?`],
            options => [
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
                `Well, I'll have a look, at least.`,
                [execute(() => (shop = true))],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/maceshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:flynn',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:flynn', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
