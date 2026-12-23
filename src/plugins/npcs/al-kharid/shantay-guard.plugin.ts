import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Shantay Pass's patrolling guards (837). The OSRS wiki's Transcript:Shantay Guard (rev 14305933) has his line;
 * Lost City 377's shantay_pass.rs2 (289's) adds the box after it, which the transcript does not record, and the mood.
 * (The gate guard, 838, who lets a player into the desert, is the Shantay Pass's.)
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            guard => [Mood.neutral, `Go talk to Shantay. I'm on duty and I don't have time to talk to the likes of you!`],
            text => `The guard seems quite bad tempered, probably from having to wear heavy armour in this intense heat.`,
        ],
    );
};

export default {
    pluginId: 'rs:shantay_guard',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:shantay_guard',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
