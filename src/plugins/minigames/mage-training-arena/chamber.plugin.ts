import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setItemSpellRule } from '@plugins/skills/magic/item-spell-rules';
import { HOLE, ORB, SHAPES, depositOrbs, enchantShape, takeShape } from './chamber';

/** The Enchanting Chamber's piles, its hole, and the enchantments cast in it. */
setItemSpellRule('mage-training-arena-chamber', enchantShape);

export default {
    pluginId: 'rs:mage_training_arena_chamber',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: SHAPES.map(({ pile }) => pile),
            options: 'take-from',
            walkTo: true,
            handler: ({ player, object }) => takeShape(player, `rs:object/${object.objectId}`),
        },
        { type: 'object_interaction', objectIds: HOLE, options: 'deposit', walkTo: true, handler: ({ player }) => depositOrbs(player) },
        // "You can either deposit each item individually or all at once" (2334)
        { type: 'item_on_object', objectIds: HOLE, itemIds: ORB, walkTo: true, handler: ({ player }) => depositOrbs(player, 1) },
    ],
} satisfies ContentPlugin;
