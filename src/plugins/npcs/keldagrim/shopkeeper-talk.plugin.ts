import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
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

const farewell: DialogueTree = [
    player => [Mood.happy, `Thanks for telling me. Bye!`],
    keeper => [Mood.happy, `Take care, straight shooting.`],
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
    options => [
        `How do I make one for myself?`,
        [
            player => [Mood.quiz, `How do I make one for myself?`],
            keeper => [
                Mood.neutral,
                `Well, firstly you'll need to chop yourself some wood, then use a knife on the wood to whittle out a nice crossbow stock like these here.`,
            ],
            player => [Mood.neutral, `Wood fletched into stock... check.`],
            keeper => [
                Mood.neutral,
                `Then get yourself some metal and a hammer and smith yourself some limbs for the bow, mind that you use the right metals and woods though as some wood is too light to use with some metal and vice versa.`,
            ],
            player => [Mood.quiz, `Which goes with which?`],
            keeper => [
                Mood.neutral,
                `Wood and Bronze as they're basic materials, Oak and Blurite, Willow and Iron, Steel and Teak, Mithril and Maple, Adamantite and Mahogany and finally Runite and Yew.`,
            ],
            player => [Mood.quiz, `Ok, so I have my stock and a pair of limbs... what now?`],
            keeper => [
                Mood.neutral,
                `Simply take a hammer and smack the limbs firmly onto the stock. You'll then need a string, only they're not the same as normal bows. You'll need to dry some large animal's meat to get sinew, then spin that on a spinning wheel, it's the only thing we've found to be strong enough for a crossbow.`,
            ],
            options => [
                `What about magic logs?`,
                [
                    player => [Mood.quiz, `What about magic logs?`],
                    keeper => [
                        Mood.confused,
                        `Well.. I don't rightly know... us dwarves don't work with magic, we prefer gold and rock. Much more stable. I guess you could ask the humans at the rangers guild to see if they can do something but I don't want anything to do with it!`,
                    ],
                    ...farewell,
                ],
                `Thanks for telling me. Bye!`,
                farewell,
            ],
        ],
        `What about ammo?`,
        [
            player => [Mood.quiz, `What about ammo?`],
            keeper => [
                Mood.neutral,
                `You can smith yourself lots of different bolts, don't forget to flight them with feathers like you do arrows though. You can poison any untipped bolt but there's also the option of tipping them with gems then enchanting them with runes. This can have some pretty powerful effects.`,
            ],
            ...farewell,
        ],
        `Thanks for telling me. Bye!`,
        farewell,
    ],
];

export default {
    pluginId: 'rs:keldagrim_shopkeeper_talk',
    hooks: [shopkeeperTalk('rs:stonemason', stonemason), shopkeeperTalk('rs:hirko', hirko)],
} as ContentPlugin;
