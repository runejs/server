import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What the four farming shops' keepers say (11 July 2005): the OSRS wiki's transcripts, standard dialogue. Trade is the shops
 * plugin's. Alice's thanks after Animal Magnetism are left out: that quest is not built.
 *
 * UNVERIFIED (MF-61): the moods of three lines, of which no recording is known; the others are recorded (OSRS 465 t10078, Sarah).
 */

const farmer = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Hello. How can I help you?`],
    options => [
        `What are you selling?`,
        [...shop],
        `Can you give me any Farming advice?`,
        [player => [Mood.quiz, `Can you give me any Farming advice?`], keeper => [Mood.neutral, `Yes - ask a gardener.`]],
        `I'm okay, thank you.`,
        [player => [Mood.neutral, `I'm okay, thank you.`]],
    ],
];

const thanks: DialogueTree = [player => [Mood.happy, `Thank you, that's very kind.`]];

/** Sarah, south of Falador, whose loom it is. */
const sarah = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Hello. How can I help you?`],
    (options, tag_menu) => [
        `What are you selling?`,
        [player => [Mood.quiz, `What are you selling?`], ...shop],
        `Can you give me any Farming advice?`,
        [player => [Mood.quiz, `Can you give me any Farming advice?`], keeper => [Mood.neutral, `Yes - ask a gardener.`], goto('tag_menu')],
        `Can you tell me how to use the loom?`,
        [
            player => [Mood.quiz, `Can you tell me how to use the loom?`],
            keeper => [
                Mood.neutral,
                `Well, it's actually my loom, but I don't mind you using it, if you like. You can use it to weave sacks and baskets in which you can put vegetables and fruit.`,
            ],
            options => [
                `What do I need to weave sacks?`,
                [
                    player => [Mood.quiz, `What do I need to weave sacks?`],
                    keeper => [
                        Mood.neutral,
                        `Well, the best sacks are made with jute fibres; you can grow jute yourself in a hops patch. I'd say about 4 jute fibres should be enough to weave a sack.`,
                    ],
                    ...thanks,
                ],
                `What do I need to weave baskets?`,
                [
                    player => [Mood.quiz, `What do I need to weave baskets?`],
                    keeper => [
                        Mood.neutral,
                        `Well, the best baskets are made with young branches cut from a willow tree. You'll need a very young willow tree; otherwise, the branches will have grown too thick to be able to weave. I suggest growing your own.`,
                    ],
                    keeper => [
                        Mood.neutral,
                        `You can cut the branches with a standard pair of secateurs. You will probably need about 6 willow branches to weave a complete basket.`,
                    ],
                    ...thanks,
                ],
                `Thank you, that's very kind.`,
                [...thanks],
            ],
        ],
        `I'm okay, thank you.`,
        [player => [Mood.neutral, `I'm okay, thank you.`]],
    ],
];

const plugin: ContentPlugin = {
    pluginId: 'rs:farming_shopkeeper_talk',
    hooks: [
        shopkeeperTalk('rs:sarah', sarah),
        shopkeeperTalk('rs:vanessa', farmer),
        shopkeeperTalk('rs:richard:2306', farmer),
        shopkeeperTalk('rs:alice', farmer),
    ],
};

export default plugin;
