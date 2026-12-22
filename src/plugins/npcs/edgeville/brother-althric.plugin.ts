import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Brother Althric, who tends the roses behind the Edgeville monastery. The words are the OSRS wiki's Transcript:Brother
 * Althric (rev 15033314); his parts in Garden of Tranquillity and Fairytale I are those quests'.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'althric' }],
        [
            player => [Mood.neutral, `Very nice rosebushes you have here.`],
            althric => [
                Mood.neutral,
                `Yes, it has taken me many long hours in this garden to bring them to this state of near-perfection.`,
            ],
        ],
    );
};

export default {
    pluginId: 'rs:brother_althric',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:brother_althric',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
