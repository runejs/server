import type { ContentPlugin } from '@engine/plugins/plugin.types';

/** Brother Omad's monks, south of Ardougne, before Monk's Friend: the OSRS wiki's Transcript:Monk and Lost City 377's ardounge_monk.rs2. */
export default {
    pluginId: 'rs:ardougne_monastery_monks',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:monk:281',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: ({ npc }) => npc.say('Peace brother'),
        },
    ],
} as ContentPlugin;
