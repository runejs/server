import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Zambo of Karamja Wines, Spirits and Beers, Musa Point. No OSRS transcript records him, so his talk is Lost City 377's
 * zambo.rs2 (289's), moods and all: "Yes please." opens the shop at once. Not here: Alfred Grimhand's Barcrawl (its
 * quest). Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'zambo' }],
        [
            zambo => [Mood.quiz, `Hey, are you wanting to try some of my fine wines and spirits? All brewed locally on Karamja island.`],
            options => [`Yes please.`, [execute(() => (shop = true))], `No, thank you.`, [player => [Mood.neutral, `No, thank you.`]]],
        ],
    );
    if (shop) {
        findShop('rs:shop/boozeshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:zambo',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:zambo', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
