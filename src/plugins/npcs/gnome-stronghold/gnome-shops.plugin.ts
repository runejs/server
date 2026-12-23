import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Gulluck of Gulluck and Sons and Heckel Funch of Funch's Fine Groceries, the Grand Tree. Their talk is the OSRS wiki's
 * Transcript:Gulluck (rev 14516941) and Transcript:Heckel Funch (rev 15131467), standard dialogue, which Lost City 377's
 * gulluck.rs2 (289's) and heckel_funch.rs2 (377 work) match line for line; the moods are theirs. Not here: their Gnome
 * Restaurant deliveries and Heckel's treasure trail. Trade is the shops plugin's.
 */
const gulluck: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'gulluck' }],
        [
            player => [Mood.neutral, `Hello.`],
            gulluck => [Mood.happy, `Good day brave adventurer! Could I interest you in my fine selection of weapons?`],
            options => [
                `I'll take a look.`,
                [player => [Mood.neutral, `I'll take a look.`], execute(() => (shop = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`], gulluck => [Mood.angry, `Grrrr!`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/gnomeshop_gulluck')?.open(player);
    }
};

const heckel: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'heckel' }],
        [
            player => [Mood.happy, `Hello there.`],
            heckel => [
                Mood.happy,
                `Good day to you my friend, a beautiful one at that. Would you like some groceries? I have all sorts. Alcohol also, if you're partial to a drink.`,
            ],
            options => [
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`], heckel => [Mood.neutral, `Ahh well, all the best to you.`]],
                `I'll have a look.`,
                [
                    player => [Mood.neutral, `I'll have a look.`],
                    heckel => [Mood.neutral, `There's a good human.`],
                    execute(() => (shop = true)),
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/gnomeshop_heck')?.open(player);
    }
};

export default {
    pluginId: 'rs:gnome_shops',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:gulluck', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: gulluck },
        {
            type: 'npc_interaction',
            npcs: 'rs:heckel_funch',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: heckel,
        },
    ],
};
