import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { OBELISKS, activate } from './wilderness-obelisks';

const plugin: ContentPlugin = {
    pluginId: 'rs:wilderness_obelisks',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: Object.keys(OBELISKS).map(id => `rs:object/${id}`),
            options: 'activate',
            walkTo: true,
            handler: ({ player, object }) => void activate(player, object),
        },
    ],
};

export default plugin;
