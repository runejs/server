import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type GameSet, matchAt, matchOf } from './match';
import { tableAt } from './tables';

/** What every game's plugin has alike: a draw is offered, and a table in use is clicked. Resigning closes the window, which is the client's own doing. */
export const tableHooks = ({ play, table }: GameSet): ContentPlugin['hooks'] => [
    {
        type: 'button',
        widgetId: play.widgetId,
        buttonIds: play.offerDraw,
        handler: ({ player }) => matchOf(player)?.offerDraw(player),
    },
    {
        // "you can observe other peoples games by clicking on a game table that's being used by other players" (Jagex's manual, article 1978)
        type: 'object_interaction',
        objectIds: `rs:object/${table}`,
        options: 'view-game',
        walkTo: true,
        handler: ({ player, object }) => {
            const at = tableAt(object);
            if (at) {
                matchAt(player.instance, at)?.lookOn(player);
            }
        },
    },
];
