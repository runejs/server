import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The guard at Varrock's east gate (368). His talk is the OSRS wiki's Transcript:Guard (East Varrock) (rev 15023603),
 * which Lost City 377's east_gate.rs2 (289's) matches; the mood is its. His search of a player during Biohazard is the
 * quest's (quests/biohazard/samples.ts).
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guard' }],
        [guard => [Mood.neutral, `Please don't disturb me, I've got to keep any eye out for suspicious individuals.`]],
    );
};

export default {
    pluginId: 'rs:varrock_east_gate_guard',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:guard:7', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
