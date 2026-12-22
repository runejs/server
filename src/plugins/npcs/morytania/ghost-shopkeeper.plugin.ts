import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Port Phasmatys' ghost shopkeeper, who makes sense to a player wearing a ghostspeak amulet alone, trading or talking (the
 * OSRS wiki's Ghost shopkeeper, and its transcript, rev 14292095).
 *
 * UNVERIFIED (MF-61): his mood. A recording of him would settle it.
 */
const AMULET = 'rs:ghostspeak_amulet';

const openShop = (player: Player): void => {
    findShop('rs:shop/ahoy_generalshop')?.open(player);
};

const understood =
    (then: (action: NpcInteractionAction) => void | Promise<void>) =>
    async (action: NpcInteractionAction): Promise<void> => {
        const { player, npc } = action;
        if (!player.isItemEquipped(AMULET)) {
            await dialogue([player, { npc, key: 'ghost' }], [ghost => [Mood.neutral, `Woooo wooo wooooo woooo`]]);
            player.sendMessage('You cannot understand the ghost.');
            return;
        }
        await then(action);
    };

const canIHelp = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    let opens = false;
    await dialogue(
        [player, { npc, key: 'ghost' }],
        [
            ghost => [Mood.neutral, `Can I help you at all?`],
            options => [
                `Yes please. What are you selling?`,
                [execute(() => (opens = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (opens) {
        openShop(player);
    }
};

export default {
    pluginId: 'rs:ghost_shopkeeper',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:ghost_shopkeeper',
            options: 'trade',
            walkTo: true,
            handler: understood(({ player }) => openShop(player)),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:ghost_shopkeeper',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: understood(canIHelp),
        },
    ],
} as ContentPlugin;
