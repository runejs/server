import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';

/**
 * Olivia, who sells seeds in Draynor's market (2233). The words are the OSRS wiki's Transcript:Olivia (rev 15124527), the
 * faces 2009scape's (community). Trade is the shops plugin's. She calls the guards on someone who has robbed her stall.
 */
const SHOP = 'rs:shop/seed_stall';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    if (await stallOwnerCatchesThief(player, npc)) {
        return;
    }
    let trades = false;
    await dialogue(
        [player, { npc, key: 'olivia' }],
        [
            olivia => [Mood.happy, `Would you like to trade in seeds?`],
            options => [
                `Yes`,
                [execute(() => (trades = true))],
                `No`,
                [player => [Mood.neutral, `No, thanks.`]],
                `Where do I get rarer seeds from?`,
                [
                    player => [Mood.quiz, `Where do I get rarer seeds from?`],
                    olivia => [
                        Mood.happy,
                        `The Master Farmers usually carry a few rare seeds around with them, although I don't know if they'd want to part with them for any price to be honest.`,
                    ],
                ],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:olivia',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:olivia', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
