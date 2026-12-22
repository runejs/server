import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What the two traders of Zanaris' market say: Lost City 377's jakut.rs2 and irksol.rs2, whose words the OSRS wiki's
 * transcripts have too. Trade is the shops plugin's.
 */

const jukat = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Dragon swords! Here, Dragon swords! Straight from Frenaskrae!`],
    options => [
        `Yes please.`,
        [player => [Mood.happy, `Yes please!`], ...shop],
        `No thanks, I'm just browsing.`,
        [player => [Mood.neutral, `No thanks, I'm just browsing.`]],
    ],
];

const irksol = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Selling ruby rings! The best deals on rings in over twenty four hundred planes of existence!`],
    options => [
        `I'm interested in these deals.`,
        [
            player => [Mood.neutral, `I'm interested in these deals.`],
            keeper => [Mood.neutral, `Aha! A connoisseur! Check out these beauties!`],
            ...shop,
        ],
        `No thanks, just browsing.`,
        [player => [Mood.neutral, `No thanks, just browsing.`], keeper => [Mood.neutral, `Fair enough.`]],
    ],
];

const plugin: ContentPlugin = {
    pluginId: 'rs:zanaris_shopkeeper_talk',
    hooks: [shopkeeperTalk('rs:jukat', jukat), shopkeeperTalk('rs:irksol', irksol)],
};

export default plugin;
