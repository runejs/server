import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Horvik, Varrock's armourer. His talk is the OSRS wiki's Transcript:Horvik (rev 15095388), standard dialogue: "Do you
 * want to trade?" opens his shop at once. Lost City 377's horvik.rs2 is 289's (a player line and "Yes, I have a fine
 * selection of armour." before the shop). The moods are horvik.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'horvik' }],
        [
            horvik => [Mood.happy, `Hello, do you need any help?`],
            options => [
                `No thanks. I'm just looking around.`,
                [
                    player => [Mood.happy, `No thanks. I'm just looking around.`],
                    horvik => [Mood.happy, `Well, come and see me if you're ever in need of armour!`],
                ],
                `Do you want to trade?`,
                [execute(() => (shop = true))],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/armourshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:horvik',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:varrock_horvic',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
