import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Seth Groats, the farmer east of the River Lum. The words are the OSRS wiki's Transcript:Seth Groats (rev 15095386).
 *
 * His face is recorded (OSRS 3179 t14989).
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'seth' }], [seth => [Mood.neutral, `M'arnin'....going to milk me cowsies!`]]);
};

export default {
    pluginId: 'rs:seth_groats',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:seth_groats', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
