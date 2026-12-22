import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type Area, areaContains } from '@engine/world/map/area';

/**
 * Candles and torches lit with a tinderbox and put out again: Lost City 377's light_source.rs2, whose candles light without a word.
 * The lanterns, and the dark they are for, are not built.
 *
 * UNVERIFIED (LI-1): that nothing is said when one is put out. No source has a line or a sound. A recording, or a video of
 * 2005-07, would settle it.
 */
const TINDERBOX = 'rs:tinderbox';
const TORCH = { unlit: 'rs:unlit_torch', lit: 'rs:lit_torch' };
const LIGHTS = [{ unlit: 'rs:candle', lit: 'rs:lit_candle' }, { unlit: 'rs:black_candle', lit: 'rs:lit_black_candle' }, TORCH];
/** The Fishing Platform, whose crossing wets the tinderbox. */
const PLATFORM: Area = { x: 2760, y: 3271, w: 45, h: 57 };

const light: itemOnItemActionHandler = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }) => {
    const kind = LIGHTS.find(({ unlit }) => [usedItem.itemId, usedWithItem.itemId].includes(gameId(unlit)));
    if (!kind) {
        return;
    }
    if (kind === TORCH && areaContains(PLATFORM, player.position)) {
        player.sendMessage("Your tinderbox is damp from the sea crossing. It won't light here.");
        return;
    }
    const slot = usedItem.itemId === gameId(kind.unlit) ? usedSlot : usedWithSlot;
    player.inventory.set(slot, { itemId: gameId(kind.lit), amount: 1 });
    if (kind === TORCH) {
        player.sendMessage('You light the lit torch.');
    }
};

const putOut: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const kind = LIGHTS.find(({ lit }) => gameId(lit) === itemId);
    if (kind && player.inventory.items[itemSlot]?.itemId === itemId) {
        player.inventory.set(itemSlot, { itemId: gameId(kind.unlit), amount: 1 });
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:lights',
    hooks: [
        {
            type: 'item_on_item',
            items: LIGHTS.map(({ unlit }) => ({ item1: gameId(TINDERBOX), item2: gameId(unlit) })),
            handler: light,
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: LIGHTS.map(({ lit }) => lit),
            options: 'extinguish',
            handler: putOut,
        },
    ],
};

export default plugin;
