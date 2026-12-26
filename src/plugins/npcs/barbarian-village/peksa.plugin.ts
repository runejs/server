import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { asksForTheScorpion } from '@plugins/quests/scorpion-catcher/asked-of-peksa';

/**
 * Peksa of the Helmet Shop, Barbarian Village. His talk is the OSRS wiki's Transcript:Peksa (rev 15094839), standard
 * dialogue: "I could be, yes." opens the shop at once, and a refusal is answered "Well, come back if you change your
 * mind." (Lost City 377's peksa.rs2, 289's, has a player line before the shop and no answer to the refusal; the answer
 * takes the neutral face: no mood source, needs-source). The other moods are peksa.rs2's. Scorpion Catcher's question is
 * the quest's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'peksa' }],
        [
            peksa => [Mood.quiz, `Are you interested in buying or selling a helmet?`],
            options => [
                `I could be, yes.`,
                [execute(() => (shop = true))],
                `No, I'll pass on that.`,
                // UNVERIFIED (MT-1): no source has a face for this line; it is neutral. A recording would settle it.
                [player => [Mood.neutral, `No, I'll pass on that.`], peksa => [Mood.neutral, `Well, come back if you change your mind.`]],
                ...asksForTheScorpion(player),
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/helmetshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:peksa',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:peksa', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
