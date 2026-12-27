import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { horaciosGarden } from '@plugins/quests/tribal-totem/parcels';

/**
 * Horacio, Lord Handelmort's gardener, East Ardougne. His talk is the OSRS wiki's Transcript:Horacio (rev 15094845),
 * which Lost City 377's horacio.rs2 (289's) matches line for line; the moods are its. The questions about the
 * garden round the back are Tribal Totem's. Not here: his treasure trail lines.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'horacio' }],
        [
            horacio => [Mood.happy, `It's a fine day to be out in the garden isn't it?`],
            options => [
                `Yes, it's very nice.`,
                [player => [Mood.neutral, `Yes, it's very nice.`], horacio => [Mood.happy, `Days like these make me glad to be alive!`]],
                `So... who are you?`,
                [
                    player => [Mood.quiz, `So... who are you?`],
                    horacio => [
                        Mood.neutral,
                        `My name is Horacio Dobson. I'm the gardener to Lord Handelmort. Take a look around this beautiful garden, all of this is my handiwork.`,
                    ],
                    ...horaciosGarden(player),
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:horacio',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:horacio', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
