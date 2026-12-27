import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Garai and Nkuku of Nardah, who live about the Barbarian Village too. The words are the OSRS wiki's Transcript:Garai (rev
 * 15033563) and Transcript:Nkuku (rev 15081195), as they are before Spirits of the Elid, which has its own for them.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const ANSWERS: Record<string, string> = {
    'rs:garai': `And a good day to you too.`,
    'rs:nkuku': `May Saradomin be with you.`,
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'villager' }],
        [player => [Mood.neutral, `Good day to you.`], villager => [Mood.neutral, ANSWERS[npc.key]]],
    );
};

export default {
    pluginId: 'rs:nardah_folk',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: Object.keys(ANSWERS),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
