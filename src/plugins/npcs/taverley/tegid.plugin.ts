import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Tegid at his washing by Taverley's lake: the OSRS wiki's Transcript:Tegid (rev 15079298), as before Eadgar's Ruse.
 *
 * The faces are recorded (OSRS 3249 t603 to t606).
 */
const talkToTegid: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'tegid' }],
        [
            player => [Mood.happy, `So, you're doing laundry, eh?`],
            tegid => [Mood.neutral, `Yes. What is it to you?`],
            player => [Mood.happy, `Nice day for it.`],
            tegid => [Mood.neutral, `I suppose it is.`],
        ],
    );
};

export default {
    pluginId: 'rs:tegid',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:tegid', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToTegid },
    ],
};
