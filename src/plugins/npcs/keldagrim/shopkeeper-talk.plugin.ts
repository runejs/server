import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { crossbowQuestions, farewell } from '../shops/crossbow-talk';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * The two shopkeepers of Keldagrim who came after Lost City 377, spoken to: the OSRS wiki's Transcript:Stonemason
 * (rev 14306989) and Transcript:Hirko (rev 14632159), standard dialogue. Trade is the shops plugin's. Hirko's offer of
 * a bolt pouch is left out: the pouch does nothing yet.
 *
 * UNVERIFIED (MF-61): the moods are ours; the transcripts give none. A recording of the two would settle them.
 */
const stonemason = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.happy, `Do you want to buy any stone for building? Or gold leaf?`],
    (options, tag_buy) => [
        `Yes please.`,
        shop,
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
        `What kind of stone do you sell?`,
        [
            player => [Mood.quiz, `What kind of stone do you sell?`],
            keeper => [
                Mood.neutral,
                `A few kinds. Limestone, of course. Here in Keldagrim we're surrounded by the stuff so I can practically give it away! You'll be able to build some kinds of furniture out of that.`,
            ],
            keeper => [
                Mood.neutral,
                `Marble is much better, of course, but it costs a lot for me to get hold of it. You can make some beautiful pieces of furniture out of that.`,
            ],
            keeper => [Mood.neutral, `I also sell gold leaf, which can be used to decorate furniture made of marble or mahogany.`],
            keeper => [
                Mood.neutral,
                `Then for the very special furniture I sell these magic stones. Only the most skilled builders can work them, but they can create a few amazing pieces of furniture with them.`,
            ],
            keeper => [Mood.quiz, `So, do you want to buy anything?`],
            goto('tag_buy'),
        ],
    ],
];

const hirko = (): DialogueTree => [
    keeper => [Mood.happy, `Hello there!`],
    player => [Mood.quiz, `Hello, what's in those boxes?`],
    keeper => [Mood.happy, `Aha, interested in my crossbows are you?`],
    player => [Mood.quiz, `Are they any good?`],
    keeper => [
        Mood.happy,
        `They're dwarven engineering at its best. If you've got enough skill in crafting, smithing and fletching, you can even make them yourself. You can buy some of the parts here and make the rest yourself.`,
    ],
    ...crossbowQuestions(farewell),
];

export default {
    pluginId: 'rs:keldagrim_shopkeeper_talk',
    hooks: [shopkeeperTalk('rs:stonemason', stonemason), shopkeeperTalk('rs:hirko', hirko)],
} as ContentPlugin;
