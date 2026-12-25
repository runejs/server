import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Tegid at his washing by Taverley's lake: the OSRS wiki's Transcript:Tegid (rev 15079298), as before Eadgar's Ruse.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const talkToTegid: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'tegid' }],
        [
            player => [Mood.neutral, `So, you're doing laundry, eh?`],
            tegid => [Mood.neutral, `Yes. What is it to you?`],
            player => [Mood.neutral, `Nice day for it.`],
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
