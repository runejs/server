import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The seers of Seers' Village and the poison salesman of its inn, as they talk before Scorpion Catcher and Murder Mystery.
 * The seers' words are the OSRS wiki's Transcript:Seer (rev 15238746), which Lost City 377's seer.rs2 agrees with, and its
 * moods; the salesman's are its poison_salesman.rs2, since the wiki lacks what he says before the quest.
 */
const talkToSeer: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'seer' }],
        [
            seer => [Mood.happy, `Many greetings.`],
            options => [
                `Many greetings.`,
                [
                    player => [Mood.happy, `Many greetings.`],
                    seer => [Mood.happy, `Remember, whenever you set out to do something, something else must be done first.`],
                ],
                `I seek knowledge and power!`,
                [
                    player => [Mood.neutral, `I seek knowledge and power!`],
                    seer => [Mood.neutral, `Knowledge comes from experience, power comes from battleaxes.`],
                ],
            ],
        ],
    );
};

const talkToSalesman: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'salesman' }],
        [salesman => [Mood.sad, `I'm afraid I'm all sold out of poison at the moment. People know a bargain when they see it!`]],
    );
};

export default {
    pluginId: 'rs:seers_and_poison',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:seer', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToSeer },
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
