import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { BALL, PARTS, addTo, pickUp, setUp, startFiring } from './multicannon';

/** The dwarf multicannon's clicks: on its base in the inventory, and on it where it stands. */
const [CANNON, BASE, STAND, BARRELS] = ['rs:object/6', 'rs:object/7', 'rs:object/8', 'rs:object/9'];
const STANDING = [CANNON, BASE, STAND, BARRELS];

export default {
    pluginId: 'rs:dwarf_multicannon',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: PARTS[0],
            options: 'set-up',
            handler: ({ player }) => setUp(player),
        },
        {
            type: 'item_on_object',
            objectIds: STANDING,
            itemIds: [...PARTS, BALL],
            walkTo: true,
            handler: ({ player, object, item }) => addTo(player, object, item.itemId),
        },
        {
            type: 'object_interaction',
            objectIds: STANDING,
            options: 'pick-up',
            walkTo: true,
            handler: ({ player, object }) => pickUp(player, object),
        },
        {
            type: 'object_interaction',
            objectIds: CANNON,
            options: 'fire',
            walkTo: true,
            handler: ({ player, object }) => startFiring(player, object),
        },
    ],
} satisfies ContentPlugin;
