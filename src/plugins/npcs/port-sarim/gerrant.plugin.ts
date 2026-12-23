import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Gerrant of Gerrant's Fishy Business, Port Sarim. His talk is the OSRS wiki's Transcript:Gerrant (rev 15131443),
 * standard dialogue, which Lost City 377's gerrant.rs2 (289's) matches; the moods are its. Not here: Heroes' Quest's lava
 * eel question (the quest is not built) and his treasure trail lines. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'gerrant' }],
        [
            gerrant => [Mood.happy, `Welcome! You can buy fishing equipment at my store. We'll also buy anything you catch off you.`],
            options => [
                `Let's see what you've got then.`,
                [player => [Mood.neutral, `Let's see what you've got then.`], execute(() => (shop = true))],
                `Sorry, I'm not interested.`,
                [player => [Mood.neutral, `Sorry, I'm not interested.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/fishingshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:gerrant',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:gerrant', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
