import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Taverley's and Burthorpe's shopkeepers: Gaius of the two-handed sword shop and Jatix of the herblore shop, from the
 * OSRS wiki's Transcript:Gaius (rev 15127951) and Transcript:Jatix (rev 15127538), whose shop choices open the shop at
 * once (Lost City 377's gaius.rs2 and jatix.rs2, 289's, have a player line first); and Helemos of the Heroes' Guild,
 * from Transcript:Helemos (rev 15006183), which helemos.rs2 matches. The moods are the scripts'. Trade is the shops
 * plugin's.
 */
const gaius: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'gaius' }],
        [
            gaius => [Mood.happy, `Welcome to my two-handed sword shop.`],
            options => [
                `Let's trade.`,
                [execute(() => (shop = true))],
                `Thanks, but not today.`,
                [player => [Mood.neutral, `Thanks, but not today.`], gaius => [Mood.happy, `Very well, but do please call again.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/2handedshop')?.open(player);
    }
};

const jatix: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'jatix' }],
        [
            jatix => [Mood.neutral, `Hello, how can I help you?`],
            options => [
                `What are you selling?`,
                [execute(() => (shop = true))],
                `You can't; I'm beyond help.`,
                [player => [Mood.sad, `You can't; I'm beyond help.`]],
                `I'm okay, thank you.`,
                [player => [Mood.neutral, `I'm okay, thank you.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/herbloreshop')?.open(player);
    }
};

const helemos: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'helemos' }],
        [
            helemos => [Mood.neutral, `Welcome to the Heroes' Guild!`],
            options => [
                `So do you sell anything here?`,
                [
                    player => [Mood.quiz, `So do you sell anything good here?`],
                    helemos => [Mood.happy, `Why yes! We DO run an exclusive shop for our members!`],
                    execute(() => (shop = true)),
                ],
                `So what can I do here?`,
                [
                    player => [Mood.quiz, `So what can I do here?`],
                    helemos => [Mood.neutral, `Look around... there are all sorts of things to keep our guild members entertained!`],
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/dragonaxeshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:taverley_shops',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:gaius', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: gaius },
        { type: 'npc_interaction', npcs: 'rs:jatix', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: jatix },
        { type: 'npc_interaction', npcs: 'rs:helemos', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: helemos },
    ],
};
