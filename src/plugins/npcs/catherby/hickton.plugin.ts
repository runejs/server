import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Hickton of Hickton's Archery Store, Catherby (575), as filmed on 24 October 2006 (f1wFxagH05w, 1:00): "Yes please." opens the shop
 * at once, and to a player with 99 Fletching he says no more than to others; the cape stands in the shop. His mood is Lost City
 * 377's (hickton.rs2). Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let wantsShop = false;
    await dialogue(
        [player, { npc, key: 'hickton' }],
        [
            hickton => [Mood.neutral, `Welcome to Hickton's Archery Store. Do you want to see my wares?`],
            options => [
                `Yes please.`,
                [execute(() => (wantsShop = true))],
                `No, I prefer to bash things close up.`,
                [player => [Mood.neutral, `No, I prefer to bash things close up.`]],
            ],
        ],
    );
    if (wantsShop) {
        shopFor(player, 'rs:shop/archeryshop2')?.open(player);
    }
};

export default {
    pluginId: 'rs:hickton',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:hickton', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
