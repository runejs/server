import { findShop } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * The crates of rotten tomatoes by the pillories of Varrock, Seers' Village and Yanille: Buy opens Pelter's Veg Stall (Lost
 * City 377's misc_locs.rs2, loc_6839). The tramps who keep them come with the pillory, which is not built.
 */
const CRATE = 'rs:object/6839';

export default {
    pluginId: 'rs:pelters_crate',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: CRATE,
            options: 'buy',
            walkTo: true,
            scriptArriveDelay: true,
            handler: ({ player }) => findShop('rs:shop/pillory_rottenfruitshop')?.open(player),
        },
    ],
} as ContentPlugin;
