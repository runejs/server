import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * Jonny the Beard, in the Blue Moon Inn: Lost City 377's jonny_the_beard.rs2, `[opnpc1,jonny_the_beard]
 * mes("Jonny the Beard is not interested in talking.")`. His Talk-to is scripted to refuse, unlike an NPC with no
 * script, which answers "Nothing interesting happens."
 */
export default {
    pluginId: 'rs:jonny_the_beard',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:jonny_the_beard',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: ({ player }) => player.sendMessage('Jonny the Beard is not interested in talking.'),
        },
    ],
} as ContentPlugin;
