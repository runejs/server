import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * The bandit camp's leaders, Black Heather, Donny the lad and Speedy Keith: Lost City 377's bandit_camp_leaders.rs2,
 * `[opnpc1,_bandit_camp_leader] mes("<npc_name> is not interested in talking.")`. Scripted to refuse, unlike an NPC
 * with no script, which answers "Nothing interesting happens."
 */
export default {
    pluginId: 'rs:bandit_camp_leaders',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:black_heather', 'rs:donny_the_lad', 'rs:speedy_keith'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: ({ player, npc }) => player.sendMessage(`${npc.name} is not interested in talking.`),
        },
    ],
} as ContentPlugin;
