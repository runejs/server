import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Martin the Master Gardener, by Draynor's market, who sells the Skillcape of Farming since 18 October 2006. What he says of his cape is the
 * same in OSRS (the wiki's transcript, rev 15079323) and on the server of 2009, but for the herbs OSRS's cape yields; the sale is OSRS's,
 * recorded to the price, faces too (3131 t5565). What he has for Fairytale waits for it.
 *
 * UNVERIFIED (MR-36): the sale and its end are OSRS's alone. A film of 2006-07 would settle them.
 */
const THE_CAPE: DialogueTree = [
    player => [Mood.quiz, `What is that cape you're wearing?`],
    master => [
        Mood.happy,
        `This is a Skillcape of Farming, isn't it incredible? It's a symbol of my ability as the finest farmer in the land!`,
    ],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let pays = false;
    const theSale: DialogueTree = [
        player => [Mood.quiz, `Can I buy a Skillcape of Farming from you?`],
        master => [Mood.neutral, `Of course, fellow farmer. That'll be 99000 coins.`],
        options => [
            `I'm not paying that!`,
            [
                player => [Mood.neutral, `I'm not paying that.`],
                master => [Mood.neutral, `No skin off my teeth, but if you change your mind, the price will still be the same.`],
            ],
            `Sure, not many people own one.`,
            [player => [Mood.happy, `Sure, not many people own one.`], execute(() => (pays = true))],
        ],
    ];
    await dialogue([player, { npc, key: 'master' }], isMaster(player, 'farming') ? theSale : THE_CAPE);
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'farming',
            hood: 'rs:farming_hood',
            farewell: `That's true; us Master Farmers are a unique breed.`,
        });
    }
};

export default {
    pluginId: 'rs:master_gardener',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:martin_the_master_gardener',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talk,
        },
    ],
} satisfies ContentPlugin;
