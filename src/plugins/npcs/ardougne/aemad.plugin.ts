import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Aemad and Kortan of Aemad's Adventuring Supplies, East Ardougne. Their greeting is a 2007 capture's (a screenshot
 * archived from runescape.salmoneus.net, aemadshop.gif, which Lost City 377's aemad.rs2 cites and matches: "Hello you
 * look like a bold adventurer..."), where the OSRS transcripts (Aemad rev 14288600, Kortan rev 14298953) have OSRS's
 * later "Hello there."; the rest the transcripts and the script share. The moods are aemad.rs2's. Trade is the shops
 * plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'aemad' }],
        [
            aemad => [Mood.happy, `Hello you look like a bold adventurer. You've come to the right place for adventurer's equipment.`],
            options => [
                `Oh that sounds interesting.`,
                [player => [Mood.neutral, `Oh that sounds interesting.`], execute(() => (shop = true))],
                `No, I've come to the wrong place.`,
                [
                    player => [Mood.neutral, `No, sorry, I've come to the wrong place.`],
                    aemad => [Mood.sad, `Hmph. Well, perhaps next time you'll need something from me?`],
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/adventurershop')?.open(player);
    }
};

export default {
    pluginId: 'rs:aemad',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:aemad', 'rs:kortan'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
