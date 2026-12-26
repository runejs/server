import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The poison salesman of Seers' Village's inn, as he talks before Murder Mystery: Lost City 377's poison_salesman.rs2, since the wiki lacks what
 * he says before the quest.
 */
const talkToSalesman: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'salesman' }],
        [salesman => [Mood.sad, `I'm afraid I'm all sold out of poison at the moment. People know a bargain when they see it!`]],
    );
};

export default {
    pluginId: 'rs:poison_salesman',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:poison_salesman',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToSalesman,
        },
    ],
};
