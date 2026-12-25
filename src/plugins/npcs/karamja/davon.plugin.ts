import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Davon of Davon's Amulet Store, Brimhaven. His talk is the OSRS wiki's Transcript:Davon (rev 14289914), which Lost City
 * 377's davon.rs2 (289's) matches line for line: "What are you selling?" opens the shop at once. The moods are
 * davon.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'davon' }],
        [
            davon => [Mood.neutral, `Pssst! Come here if you want to do some amulet trading.`],
            options => [
                `What are you selling?`,
                [execute(() => (shop = true))],
                `What do you mean pssst?`,
                [player => [Mood.neutral, `What do you mean pssst?`], davon => [Mood.neutral, `Errr, I was...I was clearing my throat.`]],
                `Why don't you ever restock some types of amulets?`,
                [
                    player => [Mood.neutral, `Why don't you ever restock some types of amulets?`],
                    davon => [Mood.neutral, `Some of these amulets are very hard to get. I have to wait until an adventurer supplies me.`],
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/amuletshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:davon',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:davon', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
