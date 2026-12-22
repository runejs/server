import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * Rellekka's citizens, who let nobody near their pockets before The Fremennik Trials (Lost City 289's pickpocket.rs2, and
 * the OSRS wiki's transcripts word for word). That quest is not built, so everyone is an outerlander. Whoever builds it adds
 * the pocket for those who have done it, from the same script: level 45, 65 XP, 40 coins, a chance of 40 to 240, a hit of 2,
 * and being caught by the player's Fremennik name (viking_citizen.rs2).
 */
const CITIZENS = [
    'rs:agnar',
    'rs:freidir',
    'rs:borrokar',
    'rs:lanzig',
    'rs:pontak',
    'rs:freygerd',
    'rs:lensa',
    'rs:jennella',
    'rs:sassilik',
    'rs:inga',
];

const keepAway = ({ player, npc }: NpcInteractionAction): void => {
    player.sendMessage('They are too suspicious of you for you to get close enough to steal from them.');
    npc.say('You stay away from me outerlander!');
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_fremennik_pockets',
    hooks: [{ type: 'npc_interaction', npcs: CITIZENS, options: 'pickpocket', walkTo: true, handler: keepAway }],
};

export default plugin;
