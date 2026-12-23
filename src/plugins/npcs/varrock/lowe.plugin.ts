import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Lowe of Lowe's Archery Emporium, Varrock. His talk is the OSRS wiki's Transcript:Lowe (rev 14383961), standard
 * dialogue: "Yes, please." opens his shop at once. Lost City 377's lowe.rs2 is 289's (a player line before the shop).
 * The moods are lowe.rs2's. Left out as later or not built: the transcript's Adventure Path voucher branches, and
 * lowe.rs2's medium clue (treasure trails are not built). Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'lowe' }],
        [
            lowe => [Mood.neutral, `Welcome to Lowe's Archery Emporium. Do you want to see my wares?`],
            options => [
                `Yes, please.`,
                [execute(() => (shop = true))],
                `No, I prefer to bash things close up.`,
                [player => [Mood.neutral, `No, I prefer to bash things close up.`], lowe => [Mood.neutral, `Humph, philistine.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/archeryshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:lowe',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:lowe', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
