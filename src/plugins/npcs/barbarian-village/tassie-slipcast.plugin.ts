import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Tassie Slipcast, the potter of the Barbarian Village, since 28 Feb 2005. The words are the OSRS wiki's Transcript:Tassie
 * Slipcast (rev 15095389); her part in One Small Favour is that quest's.
 *
 * UNVERIFIED (MT-20): no source gives her face, so it is neutral. A recording would settle it.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'tassie' }],
        [
            tassie => [
                Mood.neutral,
                `Please feel free to use the pottery wheel, I won't be using it all the time. Put your pots in the kiln when you've made one.`,
            ],
            tassie => [Mood.neutral, `And make sure you tidy up after yourself!`],
        ],
    );
};

export default {
    pluginId: 'rs:tassie_slipcast',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:tassie_slipcast',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
