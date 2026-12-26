import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setBoardGame } from './challenge';
import { getUpFromTheTable, matchAt, matchOf } from './match';
import { COLUMN_BUTTONS, RUNELINK, beginRunelink, clickColumn } from './runelink';
import { tableAt } from './tables';

setBoardGame('runelink', beginRunelink);

const plugin: ContentPlugin = {
    pluginId: 'rs:runelink',
    hooks: [
        { type: 'player_init', handler: ({ player }) => getUpFromTheTable(player, RUNELINK.game) },
        {
            type: 'button',
            widgetId: RUNELINK.play.widgetId,
            buttonIds: COLUMN_BUTTONS,
            handler: ({ player, buttonId }) => clickColumn(player, buttonId),
        },
        {
            type: 'button',
            widgetId: RUNELINK.play.widgetId,
            buttonIds: RUNELINK.play.offerDraw,
            handler: ({ player }) => matchOf(player)?.offerDraw(player),
        },
        {
            // "you can observe other peoples games by clicking on a game table that's being used by other players" (Jagex's manual, article 1978)
            type: 'object_interaction',
            objectIds: `rs:object/${RUNELINK.table}`,
            options: 'view-game',
            walkTo: true,
            handler: ({ player, object }) => {
                const table = tableAt(object);
                if (table) {
                    matchAt(table)?.lookOn(player);
                }
            },
        },
    ],
};

export default plugin;
