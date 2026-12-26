import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import { setItemSpellRule } from '@plugins/skills/magic/item-spell-rules';
import { COLLECTOR, CUPBOARDS, THINGS, convertThing, depositCoins, searchCupboard } from './playground';

/** The Alchemists' Playground's cupboards, its collector, and the alchemy done in it. */
setItemSpellRule('mage-training-arena-playground', convertThing);
/**
 * "The items you find in this room cannot be taken out, nor can they be worn or traded" (2334).
 *
 * UNVERIFIED (MTA-13): the words, which are ours. A film of 2006-07 of one trying would settle them.
 */
setEquipRule('mage-training-arena-playground', (_, { gameId: itemId }) =>
    THINGS.some(({ item }) => gameId(item) === itemId) ? ["You can't wear the items found in this room."] : undefined,
);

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
    ],
} satisfies ContentPlugin;
