import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Jiminua of the Jungle Store, Karamja. Her talk is the OSRS wiki's Transcript:Jiminua (rev 14295502), which Lost City
 * 377's jiminua.rs2 (289's) matches line for line; the moods are jiminua.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'jiminua' }],
        [
            jiminua => [Mood.happy, `Welcome to the Jungle Store. Can I help you at all?`],
            options => [
                `Yes please. What are you selling?`,
                [player => [Mood.happy, `Yes please. What are you selling?`], execute(() => (shop = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/junglestore')?.open(player);
    }
};

export default {
    pluginId: 'rs:jiminua',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:jiminua', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
