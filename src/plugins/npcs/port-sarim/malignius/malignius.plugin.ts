import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { byItself } from '../../by-itself';
import { RAISES_AFTER, raisesTheDead } from './necromancy';
import { talkToMalignius } from './talk';

/** Malignius Mortifer, the necromancer north-west of Port Sarim: his talk, and his work, which goes on whoever is there. */
const MALIGNIUS = 'rs:malignius_mortifer';

export default {
    pluginId: 'rs:malignius_mortifer',
    hooks: [
        { type: 'npc_init', npcs: MALIGNIUS, handler: byItself(RAISES_AFTER, raisesTheDead) },
        {
            type: 'npc_interaction',
            npcs: MALIGNIUS,
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talkToMalignius,
        },
        {
            type: 'item_on_npc',
            npcs: MALIGNIUS,
            walkTo: true,
            // Recorded: OSRS 465 t11089
            handler: async ({ player, npc }) => {
                await dialogue([player, { npc, key: 'npc' }], [npc => [Mood.angry, `Oi - stop waving your items at me!`]]);
            },
        },
    ],
} satisfies ContentPlugin;
