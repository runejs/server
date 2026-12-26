import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setBoardGame } from './challenge';
import { DRAUGHTS, beginDraughts, drag } from './draughts';
import { tableHooks } from './table-hooks';

setBoardGame('draughts', beginDraughts);

const plugin: ContentPlugin = {
    pluginId: 'rs:draughts',
    hooks: [
        ...tableHooks(DRAUGHTS),
        {
            type: 'item_swap',
            widgetId: DRAUGHTS.play.widgetId,
            handler: ({ player, containerId, fromSlot, toSlot }) => {
                if (containerId === DRAUGHTS.play.board) {
                    drag(player, fromSlot, toSlot);
                }
            },
        },
    ],
};

export default plugin;
