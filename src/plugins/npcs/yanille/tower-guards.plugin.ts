import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The guards of the Watchtower, north-west of Yanille. The words are the OSRS wiki's Transcript:Tower guard (rev 14986216)
 * and Lost City 377's tower_guard.rs2 alike, the moods the script's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            player => [Mood.neutral, `Hello. What are you doing here?`],
            guard => [Mood.neutral, `We are the tower guards - our business is our own!`],
        ],
    );
};

export default {
    pluginId: 'rs:tower_guards',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:tower_guard', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
