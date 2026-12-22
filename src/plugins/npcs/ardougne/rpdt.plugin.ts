import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The RuneScape Parcel Delivery Team's employees in East Ardougne. No transcript has them, so this is Lost City 377's
 * rdpt_employee.rs2; the crate they deliver is Tribal Totem's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'employee' }],
        [employee => [Mood.neutral, `Welcome to RPDT!`], player => [Mood.neutral, `Thank you very much.`]],
    );
};

export default {
    pluginId: 'rs:rpdt',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:rpdt_employee',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
