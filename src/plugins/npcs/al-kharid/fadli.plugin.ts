import { findShop } from '@engine/config/config-handler';

/**
 * Fadli, at the Duel Arena: his fourth option opens the Shop of Distaste, the rotten tomatoes spectators throw
 * (2004scape's fadli.rs2 opnpc4, duel_rottenfruitshop). His Bank option is the bank plugin's, as every banker's.
 */
export default {
    pluginId: 'rs:fadli',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:fadli',
            options: 'buy',
            walkTo: true,
            handler: ({ player }) => findShop('rs:duel_rotten_fruit')?.open(player),
        },
    ],
};
