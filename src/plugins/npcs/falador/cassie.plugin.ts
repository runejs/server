import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Cassie of Cassie's Shield Shop, Falador. Her talk is the OSRS wiki's Transcript:Cassie (rev 15127300), standard
 * dialogue: she speaks first, and "Yes please." opens the shop at once. Lost City 377's cassie.rs2 (289's) opens with a
 * player line and has one before the shop. The moods are its. Her treasure trail lines are not built. Trade is the
 * shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'cassie' }],
        [
            cassie => [Mood.happy, `I buy and sell shields, do you want to trade?`],
            options => [`Yes please.`, [execute(() => (shop = true))], `No thank you.`, [player => [Mood.neutral, `No thank you.`]]],
        ],
    );
    if (shop) {
        findShop('rs:shop/shieldshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:cassie',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:cassie', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
