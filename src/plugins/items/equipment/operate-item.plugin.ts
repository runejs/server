import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * Operate, which our cache offers on every worn item, in the equipment tab and on the stats screen, answered for the items
 * that do nothing by it.
 */
const says =
    (line: string): itemInteractionActionHandler =>
    ({ player }) =>
        player.sendMessage(line);

const operate = (widget: typeof widgets.equipment, line: string) => ({
    type: 'item_interaction' as const,
    widgets: widget,
    options: 'operate',
    handler: says(line),
    cancelOtherActions: false,
});

export default {
    pluginId: 'rs:operate_item',
    hooks: [
        // On film, click and all: video FAYpQ9S_5_Y, 8 January 2007, at 1:11
        operate(widgets.equipment, 'There is no way to operate that item.'),
        // UNVERIFIED (MF-78): the line is on film (video CZ0g7pr1-9g, 7 October 2006, at 0:54), but not that this screen says it. A
        // film of the click would settle it
        operate(widgets.equipmentStats, 'You cannot operate that item from this interface.'),
    ],
} as ContentPlugin;
