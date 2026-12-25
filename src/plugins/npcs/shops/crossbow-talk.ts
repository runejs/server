import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What the three dwarves who sell crossbow parts, Hirko, Hura and Holoy, answer about crossbows: the same words in the OSRS
 * wiki's transcripts of each, but for how the talk of ammunition ends.
 */
export const farewell: DialogueTree = [
    player => [Mood.happy, `Thanks for telling me. Bye!`],
    keeper => [Mood.happy, `Take care, straight shooting.`],
];

export const crossbowQuestions = (afterAmmo: DialogueTree): DialogueTree => [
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
            ...afterAmmo,
        ],
        `Thanks for telling me. Bye!`,
        farewell,
    ],
];
