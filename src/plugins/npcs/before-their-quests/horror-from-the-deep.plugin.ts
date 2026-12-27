import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Larrissa on the causeway by the lighthouse, to somebody who has not begun Horror from the Deep: OSRS's Transcript:Larrissa. What she asks at the end,
 * whether one will help, is the quest's.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the faces. A film of 2006 of her would settle them.
 */
const passingThrough: DialogueTree = [
    player => [Mood.neutral, `Sorry, just passing through.`],
    npc => [Mood.sad, `Oh... my poor darling Jossik... I just know something terrible has happened...`],
];

export default {
    pluginId: 'rs:before_horror_from_the_deep',
    hooks: [
        plainTalk('rs:larrissa', [
            npc => [Mood.sad, `Oh, thank Armadyl! I am in such a worry... please help me!`],
            options => [
                `With what?`,
                [
                    player => [Mood.quiz, `With what?`],
                    npc => [
                        Mood.sad,
                        `Oh... it is terrible... horrible... My boyfriend lives here in this lighthouse, but I haven't seen him the last few days! I think something terrible has happened!`,
                    ],
                    npc => [
                        Mood.sad,
                        `Look, you can see for yourself that the light has gone out, and the front door is locked up tight! He would NEVER do that!`,
                    ],
                    npc => [
                        Mood.sad,
                        `With the light off this coastline is terribly dangerous to ships! And to lock the front door so that nobody can turn the light back on?`,
                    ],
                    player => [Mood.neutral, `Maybe he just went on holiday or something? Must be pretty boring living in a lighthouse.`],
                    npc => [
                        Mood.angry,
                        `That is terribly irresponsible! He is far too thoughtful for that! He would never leave it unattended! He would also never leave without telling me!`,
                    ],
                    npc => [
                        Mood.sad,
                        `Please, I know something terrible has happened to him... I can sense it! Please... please help me adventurer!`,
                    ],
                    options => [
                        `But how can I help?`,
                        [
                            player => [Mood.quiz, `But how can I help?`],
                            npc => [
                                Mood.sad,
                                `Well, we have to do something to get the lighthouse working again! Also, as you may have noticed, the storm that knocked the bridge out`,
                            ],
                            npc => [
                                Mood.sad,
                                `has trapped me on this causeway! You seem to have got here okay somehow, so if you could go and visit my cousin and get the spare key I left him,`,
                            ],
                            npc => [
                                Mood.sad,
                                `as well as fix the bridge enough so that I can go and speak to my family in Rellekka and tell them whats happened, I will be eternally grateful!`,
                            ],
                        ],
                        `Sorry, just passing through`,
                        [leadTo(() => passingThrough)],
                    ],
                ],
                `Sorry, just passing through`,
                [leadTo(() => passingThrough)],
            ],
        ]),
    ],
} satisfies ContentPlugin;
