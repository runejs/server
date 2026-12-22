import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Position } from '@engine/world/position';

/**
 * The newcomer map: Misthalin and Asgarnia, with a cross on the map square the reader stands in (Lost City 377's
 * newcomer_map.rs2; the 435's map draws its 36 crosses by the same config).
 */
const NEWCOMER_MAP = 'rs:newcomer_map';
const MAP = 270;
/** newcomers_pos: which of the squares has the cross. */
const CROSS_CONFIG = 106;
const OFF_THE_MAP = -1;
/** The map squares it shows: six by six, from this one in the south-west. */
const SQUARES = { x: 46, y: 49, across: 6 };
const SQUARE_SIZE = 64;

/** The square the position is on, counted eastwards from the south-west, row by row. */
export const crossAt = ({ x, y }: Position): number => {
    const column = Math.floor(x / SQUARE_SIZE) - SQUARES.x;
    const row = Math.floor(y / SQUARE_SIZE) - SQUARES.y;
    const shown = column >= 0 && row >= 0 && column < SQUARES.across && row < SQUARES.across;
    return shown ? column + row * SQUARES.across : OFF_THE_MAP;
};

const read: itemInteractionActionHandler = ({ player }) => {
    player.outgoingPackets.updateClientConfig(CROSS_CONFIG, crossAt(player.position));
    player.interfaceState.openWidget(MAP, { slot: 'screen' });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:newcomer_map',
    hooks: [{ type: 'item_interaction', widgets: widgets.inventory, itemIds: NEWCOMER_MAP, options: 'read', handler: read }],
};

export default plugin;
