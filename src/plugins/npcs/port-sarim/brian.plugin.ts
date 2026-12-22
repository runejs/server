import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Brian of Brian's Battleaxe Bazaar, Port Sarim. His talk is the OSRS wiki's Transcript:Brian (rev 15095381), standard
 * dialogue, which Lost City 377's brian.rs2 (289's) matches line for line: the choices first, no greeting. The moods are
 * brian.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'brian' }],
        [
            options => [
                `So, are you selling something?`,
                [
                    player => [Mood.neutral, `So, are you selling something?`],
                    brian => [Mood.neutral, `Yep, take a look at these great axes!`],
                    execute(() => (shop = true)),
                ],
                `'Ello.`,
                [player => [Mood.neutral, `'Ello.`], brian => [Mood.neutral, `'Ello!`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/battleaxeshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:brian',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:brian', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
