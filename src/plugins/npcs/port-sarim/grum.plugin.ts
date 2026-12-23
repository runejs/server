import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Grum of Grum's Gold Exchange, Port Sarim. His talk is the OSRS wiki's Transcript:Grum (rev 14846438), standard
 * dialogue: "Yes please." opens the shop at once (Lost City 377's grum.rs2, 289's, has a player line first). The moods
 * are grum.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'grum' }],
        [
            grum => [Mood.happy, `Would you like to buy or sell some gold jewellery?`],
            options => [
                `Yes please.`,
                [execute(() => (shop = true))],
                `No, I'm not that rich.`,
                [
                    player => [Mood.happy, `No, I'm not that rich.`],
                    grum => [Mood.angry, `Get out then! We don't want any riff-raff in here.`],
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/goldshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:grum',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:grum', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
