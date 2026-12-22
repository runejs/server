import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What the shopkeepers in and around Ardougne say: but for Rasolo, Lost City 377's scripts (fishing_guild.rs2, fionella.rs2,
 * siegfried_erkle.rs2, chadwell.rs2), whose words the OSRS wiki's transcripts have too. Trade is the shops plugin's.
 */

/** Roachey, of the Fishing Guild. */
const roachey = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Would you like to buy some fishing equipment, or sell some fish?`],
    options => [
        `Yes please.`,
        [player => [Mood.neutral, `Yes please.`], ...shop],
        `No thank you.`,
        [player => [Mood.neutral, `No thank you.`]],
    ],
];

/** Fionella, of the Legends' Guild. Her customer's last line has no full stop in either source. */
const fionella = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Can I help you at all?`],
    options => [
        `Yes please. What are you selling?`,
        [player => [Mood.neutral, `Yes please. What are you selling?`], keeper => [Mood.neutral, `Take a look.`], ...shop],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks`]],
    ],
];

/**
 * Siegfried Erkle, a floor above her: the OSRS wiki's Transcript:Siegfried Erkle (rev 14306122), with Lost City 377's moods, whose
 * words are of May 2006. Silverlight left his shop on 29 August 2006, and he says why.
 */
const siegfriedErkle = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.sad, `Hello there and welcome to the shop of useful items. Can I help you at all?`],
    (options, tag_menu) => [
        `What are you selling?`,
        [player => [Mood.neutral, `What are you selling?`], keeper => [Mood.sad, `Take a look.`], ...shop],
        `Do you sell Silverlight?`,
        [
            player => [Mood.neutral, `Do you sell Silverlight?`],
            keeper => [
                Mood.sad,
                `Silverlight? No, Sir Prysin of Varrock explained that that was a unique sword and told us to stop selling it. If you want Silverlight, but don't have it, you should speak to him.`,
            ],
            keeper => [Mood.sad, `So would you like to see what else I have?`],
            goto('tag_menu'),
        ],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`], keeper => [Mood.sad, `Okay. Well, if you change your mind, do pop back.`]],
    ],
];

/** Chadwell, of West Ardougne. */
const chadwell = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Good day. What can I get you?`],
    options => [
        `Let's see what you've got.`,
        [player => [Mood.happy, `Let's see what you've got.`], ...shop],
        `Nothing thanks.`,
        [player => [Mood.neutral, `Nothing thanks.`], keeper => [Mood.happy, `Okay then.`]],
    ],
];

/**
 * Rasolo, the merchant who wanders south of Baxtorian Falls: the OSRS wiki's Transcript:Rasolo, before Desert Treasure, which
 * is not built.
 * UNVERIFIED (MF-61): the moods are ours; the transcript gives none. A recording would settle them.
 */
const rasolo = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.happy, `Greetings friend. I am Rasolo, the famous merchant. Would you care to see my wares?`],
    options => [
        `Yes`,
        [...shop],
        `No`,
        [
            player => [Mood.neutral, `No, not really.`],
            keeper => [Mood.neutral, `As you wish. I will travel wherever the business takes me.`],
        ],
    ],
];

const plugin: ContentPlugin = {
    pluginId: 'rs:ardougne_shopkeeper_talk',
    hooks: [
        shopkeeperTalk('rs:roachey', roachey),
        shopkeeperTalk('rs:fionella', fionella),
        shopkeeperTalk('rs:siegfried_erkle', siegfriedErkle),
        shopkeeperTalk('rs:chadwell', chadwell),
        shopkeeperTalk('rs:rasolo', rasolo),
    ],
};

export default plugin;
