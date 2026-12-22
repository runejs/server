import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { DESERT, enterDesert, inDesert, leaveDesert } from './desert-heat';

const plugin: ContentPlugin = {
    pluginId: 'rs:desert_heat',
    hooks: [
        { type: 'area_enter', areas: DESERT, handler: ({ player }) => void enterDesert(player) },
        {
            type: 'area_leave',
            areas: DESERT,
            // From one part of the desert to the next is not leaving it
            handler: ({ player, to }) => {
                if (!inDesert(to)) {
                    leaveDesert(player);
                }
            },
        },
        {
            type: 'player_init',
            handler: ({ player }) => {
                if (inDesert(player.position)) {
                    void enterDesert(player);
                }
            },
        },
    ],
};

export default plugin;
