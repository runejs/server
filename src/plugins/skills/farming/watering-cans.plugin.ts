import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { animationIds } from '@engine/world/config/animation-ids';
import * as data from '../../../../data/config/water-sources.json';
import { swaps, swings } from './acts';
import { CANS } from './shed';

/** A watering can is filled at any water but a well's, "water source" being Jagex's word (the manual, 1876, 2 November 2006). */
const FULL = CANS[CANS.length - 1];

const fills: itemOnObjectActionHandler = ({ player, item, objectConfig }) => {
    if (swaps(player, findItem(item.itemId)!.key, FULL)) {
        swings(player, animationIds.fillContainerWithWater, 'tap_fill');
        player.sendMessage(`You fill the watering can from the ${(objectConfig.name ?? 'water').toLowerCase()}.`);
    }
};

export default {
    pluginId: 'rs:watering_cans',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: Object.keys(data.sources),
            itemIds: CANS.filter(can => can !== FULL),
            walkTo: true,
            handler: fills,
        },
    ],
} satisfies ContentPlugin;
