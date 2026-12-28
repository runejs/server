import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setDropRule } from '@plugins/items/item-rules';
import { BIRD, BOWS, DEAD_BIRD, isShotAt } from './hunt';
import { birdHasFallen, plucks, tellsOfKills } from './kills';
import { laysInstead } from './laying';

setDropRule('chompy-hunt toads', laysInstead);

export default {
    pluginId: 'rs:chompy_hunt',
    hooks: [
        { type: 'combat_hit', npcs: BIRD, sources: 'player', targets: 'npc', handler: isShotAt },
        { type: 'npc_death', npcs: BIRD, handler: birdHasFallen },
        { type: 'npc_interaction', npcs: DEAD_BIRD, options: 'pluck', walkTo: true, handler: plucks },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BOWS, options: 'check-kills', handler: tellsOfKills },
    ],
} satisfies ContentPlugin;
