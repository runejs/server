import { mutters } from './mutters';

/** Whoever has cured one of them is answered by Shades of Mort'ton first. */
export default {
    pluginId: 'rs:mortton_afflicted',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: [
                'rs:afflicted_razmire',
                'rs:afflicted_ulsquire',
                'rs:afflicted',
                'rs:afflicted:1258',
                'rs:afflicted:1261',
                'rs:afflicted:1262',
            ],
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: mutters,
        },
    ],
};
