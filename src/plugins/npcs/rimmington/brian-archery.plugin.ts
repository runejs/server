import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Brian of Brian's Archery Supplies, Rimmington (1860), since 29 Mar 2005; the Brian of the battleaxes is another. The
 * words are the OSRS wiki's Transcript:Brian (Rimmington) (rev 14289338). Trade is the shops plugin's.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;
const SHOP = 'rs:shop/salesman_ranging';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'brian' }],
        [
            brian => [face, `Would you like to buy some archery equipment?`],
            options => [
                `No thanks, I've got all the archery equipment I need.`,
                [
                    player => [face, `No thanks, I've got all the archery equipment I need.`],
                    brian => [face, `Okay. Fare well on your travels.`],
                ],
                `Let's see what you've got, then.`,
                [execute(() => (trades = true))],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:brian_archery',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:brian:1860', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
