import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/** What Gu'Tanoth's two shopkeepers say: Lost City 377's ogre_trader.rs2 and ogre_merchant.rs2. Trade is the shops plugin's. */

const ogreTrader = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `What the human be wantin'?`],
    options => [
        `Can I see what you are selling?`,
        [player => [Mood.neutral, `Can I see what you are selling?`], keeper => [Mood.bored, `I suppose so.`], ...shop],
        `I don't need anything.`,
        [player => [Mood.neutral, `I don't need anything.`], keeper => [Mood.bored, `As you wish.`]],
    ],
];

const ogreMerchant = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Does the little creature want to buy sumfin'?`],
    options => [
        `Yes I do.`,
        [player => [Mood.happy, `Yes I do.`], keeper => [Mood.bored, `Welcome to Grud's Herblore Stall.`], ...shop],
        `No I don't.`,
        [player => [Mood.neutral, `No I don't.`], keeper => [Mood.bored, `Suit yourself.`]],
    ],
];

const plugin: ContentPlugin = {
    pluginId: 'rs:gutanoth_shopkeeper_talk',
    hooks: [shopkeeperTalk('rs:ogre_trader', ogreTrader), shopkeeperTalk('rs:ogre_merchant', ogreMerchant)],
};

export default plugin;
