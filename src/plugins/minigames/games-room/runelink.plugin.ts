import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setBoardGame } from './challenge';
import { COLUMN_BUTTONS, RUNELINK, beginRunelink, clickColumn } from './runelink';
import { tableHooks } from './table-hooks';

setBoardGame('runelink', beginRunelink);

const plugin: ContentPlugin = {
    pluginId: 'rs:runelink',
    hooks: [
        ...tableHooks(RUNELINK),
        {
            type: 'button',
            widgetId: RUNELINK.play.widgetId,
            buttonIds: COLUMN_BUTTONS,
            handler: ({ player, buttonId }) => clickColumn(player, buttonId),
        },
    ],
};

export default plugin;
