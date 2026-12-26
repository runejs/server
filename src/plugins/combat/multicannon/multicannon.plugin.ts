import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { BALL, PARTS, addTo, loseWithItsOwner, pickUp, setUp, startFiring } from './multicannon';

/** The dwarf multicannon's clicks: on its base in the inventory, and on it where it stands. */
const [CANNON, BASE, STAND, BARRELS] = ['rs:object/6', 'rs:object/7', 'rs:object/8', 'rs:object/9'];
const STANDING = [CANNON, BASE, STAND, BARRELS];

export default {
    pluginId: 'rs:dwarf_multicannon',
    hooks: [
        // Not where one dies for sport and keeps all: a duel, a house's ring
        {
            type: 'player_death',
            handler: ({ player, rules }) => {
                if (rules.dropItems) {
                    loseWithItsOwner(player);
                }
            },
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: 'rs:cannon_base',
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
