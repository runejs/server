import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { PARTY_BALLOONS, burstsBalloon } from './balloons';
import { KNIGHT } from './knights';
import { LEVER, lever } from './lever';

/** The Party Room of Seers' Village: its lever, its balloons and its knights. */
export default {
    pluginId: 'rs:party_room',
    hooks: [
        { type: 'object_interaction', objectIds: LEVER, options: 'pull', walkTo: true, handler: lever },
        {
            type: 'object_interaction',
            objectIds: PARTY_BALLOONS,
            options: 'burst',
            walkTo: true,
            scriptArriveDelay: true,
            // Empty until the chest is there to fill them
            handler: burstsBalloon(() => false),
        },
        {
            type: 'npc_interaction',
            npcs: KNIGHT,
            options: 'talk-to',
            walkTo: true,
            handler: ({ player }) => dialogue([player], [text => 'He is too busy dancing to talk!']),
        },
    ],
} satisfies ContentPlugin;
