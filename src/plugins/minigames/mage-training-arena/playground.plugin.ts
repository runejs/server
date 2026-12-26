import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setItemSpellRule } from '@plugins/skills/magic/item-spell-rules';
import { COLLECTOR, CUPBOARDS, THINGS, convertThing, depositCoins, searchCupboard } from './playground';

/** The Alchemists' Playground's cupboards, its collector, and the alchemy done in it. */
setItemSpellRule('mage-training-arena-playground', convertThing);

export default {
    pluginId: 'rs:mage_training_arena_playground',
    hooks: [
        {
            type: 'object_interaction',
            // Shut and open alike
            objectIds: CUPBOARDS.flatMap(shut => [shut, shut + 1]),
            options: 'search',
            walkTo: true,
            handler: searchCupboard,
        },
        {
            type: 'object_interaction',
            objectIds: COLLECTOR,
            options: 'deposit',
            walkTo: true,
            handler: ({ player }) => depositCoins(player),
        },
        /**
         * "The items you find in this room cannot be taken out, nor can they be worn or traded" (2334). Ahead of the wearing of everything else,
         * which knows no place on the body for them.
         *
         * UNVERIFIED (MTA-13): the words, which are ours. A film of 2006-07 of one trying would settle them.
         */
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: THINGS.map(({ item }) => item),
            options: 'equip',
            priority: 10,
            handler: ({ player }) => player.sendMessage("You can't wear the items found in this room."),
        },
    ],
} satisfies ContentPlugin;
