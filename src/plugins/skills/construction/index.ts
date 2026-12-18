import type { PlayerCommandAction } from '@engine/action/pipe/player-command.action';
import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import { saveHouse } from '@plugins/skills/construction/home-saver';
import { openHouse } from '@plugins/skills/construction/house';
import { doorHotspotHandler, roomBuilderWidgetHandler } from '@plugins/skills/construction/room-builder';
import { instance1, instance1Max, instance2, instance2Max, roomBuilderButtonMap } from './con-constants';

export default {
    pluginId: 'rs:construction',
    hooks: [
        {
            type: 'button',
            widgetIds: 402,
            buttonIds: Object.keys(roomBuilderButtonMap).map(key => parseInt(key, 10)),
            handler: roomBuilderWidgetHandler,
        },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/15313', 'rs:object/15314'],
            options: 'build',
            walkTo: true,
            // The house is February 2006 content, after 2004Scape, so OSRS is the reference: its build options answer two
            // ticks after the player walks up (96 of 96 recordings), the arrive delay on top of scenery's tick
            scriptArriveDelay: true,
            handler: doorHotspotHandler,
        },
        {
            type: 'player_command',
            commands: ['con', 'poh', 'house'],
            handler: ({ player }: PlayerCommandAction): void => openHouse(player),
        },
        {
            type: 'player_command',
            commands: ['savepoh', 'savehouse'],
            handler: ({ player }: PlayerCommandAction): void => {
                player.sendMessage(`Saving house data...`);
                saveHouse(player);
            },
        },
        {
            type: 'player_init',
            handler: ({ player }: PlayerInitAction): void => {
                if (player.position.within(instance1, instance1Max, false) || player.position.within(instance2, instance2Max, false)) {
                    openHouse(player);
                }
            },
        },
    ],
};
