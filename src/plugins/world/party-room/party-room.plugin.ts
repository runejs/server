import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { amountOptions } from '@engine/world/actor/player/item-amount';
import { PARTY_BALLOONS, burstsBalloon } from './balloons';
import {
    CHEST_SIDE,
    CHEST_WINDOW,
    CLOSED_CHEST,
    OPEN_CHEST,
    accepts,
    comesBack,
    deposits,
    fromBalloon,
    openWindow,
    opensLid,
    shutsLid,
    withdraws,
} from './chest';
import { KNIGHT, PETE } from './knights';
import { LEVER, lever } from './lever';
import { goesRoundTheClock } from './petes-round';

/** The Party Room of Seers' Village: its lever, its balloons, its knights and its chest. */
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
            handler: burstsBalloon(fromBalloon),
        },
        { type: 'object_interaction', objectIds: CLOSED_CHEST, options: 'open', walkTo: true, scriptArriveDelay: true, handler: opensLid },
        { type: 'object_interaction', objectIds: OPEN_CHEST, options: 'shut', walkTo: true, scriptArriveDelay: true, handler: shutsLid },
        { type: 'object_interaction', objectIds: OPEN_CHEST, options: 'deposit', walkTo: true, handler: openWindow },
        { type: 'item_interaction', widgets: CHEST_SIDE, options: amountOptions('deposit'), mayPass: true, handler: deposits },
        {
            type: 'item_interaction',
            widgets: { widgetId: CHEST_WINDOW.widgetId, containerId: CHEST_WINDOW.offer },
            options: amountOptions('withdraw'),
            handler: withdraws,
        },
        { type: 'button', widgetId: CHEST_WINDOW.widgetId, buttonIds: CHEST_WINDOW.accept, handler: accepts },
        { type: 'player_init', handler: comesBack },
        { type: 'npc_init', npcs: PETE, handler: goesRoundTheClock },
        {
            type: 'npc_interaction',
            npcs: KNIGHT,
            options: 'talk-to',
            walkTo: true,
            mayPass: true,
            priority: -20,
            handler: ({ player }) => dialogue([player], [text => 'He is too busy dancing to talk!']),
        },
    ],
} satisfies ContentPlugin;
