import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Ranging Guild's bow and arrow salesman (683). His talk is the OSRS wiki's Transcript:Bow and Arrow salesman (rev
 * 14330107), less its magic crossbow question (dragon limbs, which the 435 cache does not have), which leaves Lost City
 * 377's bow_and_arrow_salesman.rs2 (289's) line for line; the moods are its. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'salesman' }],
        [
            player => [Mood.happy, `Hello.`],
            salesman => [Mood.happy, `A fair day, traveller. Would you like to see my wares?`],
            options => [
                `Yes please.`,
                [player => [Mood.happy, `Yes please.`], execute(() => (shop = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`], salesman => [Mood.neutral, `Okay good day to you.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/ranging_guild_bowshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:bow_and_arrow_salesman',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bow_and_arrow_salesman',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
