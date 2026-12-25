import type { NpcInteractionActionHook, npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/content-plugin';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Bob of Bob's Brilliant Axes, Lumbridge. His talk is the OSRS wiki's Transcript:Bob (rev 15326888), standard dialogue:
 * Lost City 377's bob.rs2 is 289's, and its own comment doubts its opening line ("This line isn't in OSRS ... but
 * exists in RSC"), which the transcript does not have, so it is left out. The chathead moods are bob.rs2's. The
 * transcript's Repair option is later: the 435 cache gives Bob Talk-to and Trade only. His repairs, of an item used on
 * him, are mending.plugin.ts's.
 */
const openShop = (player: Player): void => {
    findShop('rs:lumbridge_bobs_axes')?.open(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'bob' }],
        [
            options => [
                `Give me a quest!`,
                [player => [Mood.quiz, `Give me a quest!`], bob => [Mood.angry, `Get yer own!`]],
                `Have you anything to sell?`,
                [
                    player => [Mood.quiz, `Have you anything to sell?`],
                    bob => [Mood.happy, `Yes! I buy and sell axes! Take your pick (or axe)!`],
                    execute(() => (shop = true)),
                ],
                `Can you repair my items for me?`,
                [
                    player => [Mood.sad, `Can you repair my items for me?`],
                    bob => [
                        Mood.shock,
                        `Of course I'll repair it, though the materials may cost you. Just hand me the item and I'll have a look.`,
                    ],
                ],
            ],
        ],
    );
    if (shop) {
        openShop(player);
    }
};

const hooks: NpcInteractionActionHook[] = [
    { type: 'npc_interaction', npcs: 'rs:lumbridge_bob', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    { type: 'npc_interaction', npcs: 'rs:lumbridge_bob', options: 'trade', walkTo: true, handler: ({ player }) => openShop(player) },
];

const bobPlugin: ContentPlugin = {
    pluginId: 'rs:bob',
    hooks,
};

export default bobPlugin;
