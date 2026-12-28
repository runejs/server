import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { asksForRobe } from '@plugins/quests/eadgars-ruse/laundry';
import { Mood } from '@plugins/quests/mesanim';
import { byItself } from '../by-itself';

/**
 * Tegid at his washing by Taverley's lake: the OSRS wiki's Transcript:Tegid (rev 15079298); of his robes he speaks by Eadgar's Ruse.
 *
 * The faces are recorded (OSRS 3249 t603 to t606), and so is the washing, heard every 2 to 7 ticks: 493 times in four recordings.
 */
const TEGID = 'rs:tegid';
const WASHES_EVERY = [2, 7] as const;
const HEARD_WITHIN = 5;

const talkToTegid: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'tegid' }],
        [
            player => [Mood.happy, `So, you're doing laundry, eh?`],
            tegid => [Mood.neutral, `Yes. What is it to you?`],
            player => [Mood.happy, `Nice day for it.`],
            tegid => [Mood.neutral, `I suppose it is.`],
            ...asksForRobe(player),
        ],
    );
};

export default {
    pluginId: 'rs:tegid',
    hooks: [
        {
            type: 'npc_init',
            npcs: TEGID,
            handler: byItself(WASHES_EVERY, npc =>
                activeWorld.playLocationSound(npc.position, npc.instance.instanceId, 'rs:sound/washing', 1, HEARD_WITHIN, HEARD_WITHIN),
            ),
        },
        { type: 'npc_interaction', npcs: TEGID, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToTegid },
    ],
};
