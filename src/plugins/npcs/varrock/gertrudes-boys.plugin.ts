import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Philop and Kanel, Gertrude's youngest, west of Varrock. The words are the OSRS wiki's Transcript:Philop (rev 14842400)
 * and Transcript:Kanel (rev 14842401); Lost City 377 has only a message, from RuneScape Classic.
 *
 * UNVERIFIED (MT-20): no source gives the player's face, so it is neutral. A recording would settle it.
 */
const talk: npcInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.neutral, `Hello youngster!`], text => `The child is too busy playing to take any notice.`]);
};

export default {
    pluginId: 'rs:gertrudes_boys',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:philop', 'rs:kanel'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
