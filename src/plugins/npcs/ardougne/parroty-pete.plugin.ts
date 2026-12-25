import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Parroty Pete, who keeps the parrots of Ardougne Zoo since 5 Oct 2004. The words are the OSRS wiki's Transcript:Parroty Pete
 * (rev 15095240); the vodka was for Eadgar's Ruse, which is not built.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'pete' }],
        [
            pete => [face, `Good day, good day. Come to admire the new parrot aviary have we?`],
            options => [
                `It's very nice.`,
                [player => [face, `It's very nice.`], pete => [face, `Isn't it just?`]],
                `When did you add it?`,
                [
                    player => [face, `When did you add it?`],
                    pete => [
                        face,
                        `Just recently. It would have been sooner, but some wretch thought it would be amusing to replace their drinking water with vodka. The vet had to nurse them back to health for weeks!`,
                    ],
                ],
                `What do you feed them?`,
                [
                    player => [face, `What do you feed them?`],
                    pete => [
                        face,
                        `Well, fruit and grain mostly. I try to give them a balanced diet, but their favourite treat is pineapple chunks.`,
                    ],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:parroty_pete',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:parroty_pete', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
