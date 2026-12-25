import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { DARK_AREAS, enterTheDark, isDarkAt } from './darkness';

const plugin: ContentPlugin = {
    pluginId: 'rs:darkness',
    hooks: [
        { type: 'area_enter', areas: DARK_AREAS, handler: ({ player }) => void enterTheDark(player) },
        {
            type: 'player_init',
            handler: ({ player }) => {
                if (isDarkAt(player.position)) {
                    void enterTheDark(player);
                }
            },
        },
    ],
};

export default plugin;
