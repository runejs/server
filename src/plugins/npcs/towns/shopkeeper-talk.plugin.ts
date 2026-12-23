import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What three shopkeepers say to sell their wares: the OSRS wiki's transcripts, standard dialogue. Trade is the shops
 * plugin's; Ali Morrisane has no such option, and opens his shop by talk alone. What Rag and Bone Man and Rogue Trader add
 * is left out: neither is built.
 *
 * UNVERIFIED (MF-61): the moods of Fortunato and Ali Morrisane are ours; the transcripts give none. Recordings of them would
 * settle them.
 */

// Transcript:Wistan (rev 14310523); the moods are Lost City 377's (death_shopkeeper.rs2)
const wistan = (shop: DialogueTree): DialogueTree => [
    player => [Mood.happy, `Hi!`],
    keeper => [Mood.happy, `Welcome to Burthorpe Supplies. Your last shop before heading north into the mountains!`],
    keeper => [Mood.neutral, `Would you like to buy something?`],
    options => [
        `Yes, please.`,
        [player => [Mood.neutral, `Yes, please.`], ...shop],
        `No, thanks.`,
        [player => [Mood.neutral, `No, thanks.`]],
    ],
];

// Transcript:Fortunato (rev 15347422)
const fortunato = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Can I help you at all?`],
    options => [
        `Yes, what are you selling?`,
        [player => [Mood.quiz, `Yes, what are you selling?`], ...shop],
        `Not at the moment`,
        [
            player => [Mood.neutral, `Not at the moment.`],
            keeper => [Mood.angry, `Then move along, you filthy ragamuffin, I have customers to serve!`],
        ],
    ],
];

// Transcript:Ali Morrisane (rev 15255911)
const aliMorrisane = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.happy, `Hello, my friend. Have a look at my wares.`],
    options => [`No, I'm really too busy.`, [player => [Mood.neutral, `No, I'm really too busy.`]], `Okay.`, shop],
];

export default {
    pluginId: 'rs:town_shopkeeper_talk',
    hooks: [
        shopkeeperTalk('rs:wistan', wistan),
        shopkeeperTalk('rs:fortunato', fortunato),
        shopkeeperTalk('rs:ali_morrisane', aliMorrisane),
    ],
} as ContentPlugin;
