import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Herquin of Herquin's Gems, Falador. His talk is the OSRS wiki's Transcript:Herquin (rev 15127956), standard dialogue:
 * the player's choice first, no greeting. Lost City 377's herquin.rs2 (289's) has the same choices, words his answer
 * "Why yes this a jewel shop" (the transcript: "Why yes, this a jewel shop") and has no answer to the refusal; the
 * transcript's "Huh! Charming!" takes the neutral face (no mood source: needs-source). His treasure trail lines are not
 * built. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'herquin' }],
        [
            options => [
                `Do you wish to trade?`,
                [
                    player => [Mood.neutral, `Do you wish to trade?`],
                    herquin => [Mood.happy, `Why yes, this a jewel shop after all.`],
                    execute(() => (shop = true)),
                ],
                `Sorry I don't want to talk to you actually.`,
                // UNVERIFIED (MT-1): no source has a face for this line; it is neutral. A recording would settle it.
                [player => [Mood.neutral, `Sorry I don't want to talk to you actually.`], herquin => [Mood.neutral, `Huh! Charming!`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/gemshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:herquin',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:herquin', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
