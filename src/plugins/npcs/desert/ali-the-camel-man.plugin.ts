import { type DialogueTree, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Ali the Camel Man of Pollnivneach, before The Feud: the OSRS wiki's Transcript:Ali the Camel Man (rev 15114175). He sells his camels
 * only in that quest, and his Trade, an option since 15 August 2005, has the game's "Nothing interesting happens." during it and
 * after (the wiki's page of him). The questions about the two camels at the side and about Ali from Pollnivneach come with the quest.
 *
 * UNVERIFIED (MR-26): the words. 2009scape has the same talk worded otherwise here and there ("not sandwich fillers!"), and no source
 * dates either. The faces are 2009scape's where it has the line, and neutral elsewhere. A film of 2005-07 would settle them.
 */
const anythingElse: DialogueTree = [
    npc => [Mood.neutral, `Is there anything else I can help you with?`],
    options => [
        `Well yes actually I'd like to ask about something else.`,
        [goto('tag_CAMEL_STORE')],
        `No but thanks for your time.`,
        [player => [Mood.neutral, `No but thanks for your time.`]],
    ],
];

const theStore: DialogueTree = [
    player => [Mood.quiz, `A discount camel store?`],
    npc => [
        Mood.happy,
        `Yes - it's my great idea - selling camels at discounted prices so that the common man can experience the joys of owning a camel of their very own! They're not just a source of kebab meat you know!`,
    ],
    options => [
        `So can I buy a camel then? I'm hungry!`,
        [
            player => [Mood.quiz, `So can I buy a camel then? I'm hungry!`],
            npc => [
                Mood.angry,
                `I would never sell one to the likes of you! They are beautiful, majestic creatures, not food! Get out of my shop.`,
            ],
        ],
        `Yes, camels are beautiful creatures.`,
        [
            player => [Mood.happy, `Yes, camels are beautiful creatures.`],
            npc => [
                Mood.laugh,
                `Ah, wondrous camels! Best of all Saradomin's creations. Ships of the desert, far more useful than any horse or donkey. Truly, they are a man's best friend.`,
            ],
            npc => [Mood.neutral, `Perhaps you'd like a camel of your own? You're in the right place, if so...`],
            ...anythingElse,
        ],
        `Why would I want a camel? All they do is spit and...`,
        [
            player => [Mood.angry, `Why would I want a camel? All they do is spit and...`],
            npc => [
                Mood.angry,
                `Pah! I've seen mummies with more brains than you! If you treat camels badly then of course they're going to spit at you. May your robes never be clean again!`,
            ],
            ...anythingElse,
        ],
        `Actually, I think I was a camel in a previous life.`,
        [
            player => [Mood.confused, `Actually, I think I was a camel in a previous life.`],
            npc => [Mood.laugh, `You're teasing me now! You rogue!`],
            npc => [Mood.laugh, `Everyone laughs at the poor Discount Camel Seller.`],
            ...anythingElse,
        ],
        `So is the discount camel business good then?`,
        [
            player => [Mood.quiz, `So is the discount camel business good then?`],
            npc => [Mood.happy, `Business is booming! Pollnivneach has never seen this number of visitors.`],
            npc => [Mood.confused, `In fact I'm thinking of expanding and trying to break into the camel hire market.`],
            npc => [Mood.confused, `If only I could figure out how to get people to return the camels...`],
            ...anythingElse,
        ],
    ],
];

const theTown: DialogueTree = [
    player => [Mood.confused, `Tell me about this town.`],
    npc => [Mood.confused, `Well, Pollnivneach is a funny little place. It's a small town and you'd think it'd be nice and quiet.`],
    npc => [Mood.angry, `But those Menaphites and bandits are making the place quite unbearable.`],
    options => [
        `In what way?`,
        [
            player => [Mood.quiz, `In what way?`],
            npc => [
                Mood.angry,
                `Well, one group is as bad as the other! They steal, they fight, they cause trouble with us locals. Just yesterday one of those bandits came looking for protection money!`,
            ],
            player => [Mood.angry, `Why don't the authorities stop this?`],
            npc => [
                Mood.sad,
                `We're a small town. We don't have the resources to keep the gangs off our backs! Menaphos and Al Kharid are no help either.`,
            ],
            npc => [
                Mood.sad,
                `To tell the truth we live in hope that an outsider, someone with no ties to either group, could broker a deal to halt the hostilities between them.`,
            ],
            player => [Mood.neutral, `Hmm...`],
            ...anythingElse,
        ],
        `Well the weak will always be trodden on. Why not stand up to them?`,
        [
            player => [Mood.neutral, `Well the weak will always be trodden on. Why not stand up to them?`],
            npc => [
                Mood.neutral,
                `That's a little unfair, my friend. We can't all be brave adventurers. If we were, where would you purchase quality camels at discounted prices?`,
            ],
            npc => [
                Mood.neutral,
                `You might think about that. Anyway, isn't it the job of the brave adventurer to protect the weak and innocent from evil and harm?`,
            ],
            ...anythingElse,
        ],
        `Perhaps I could help.`,
        [
            player => [Mood.neutral, `Perhaps I could help.`],
            npc => [Mood.neutral, `Yes, perhaps you could.`],
            player => [Mood.neutral, `You know the politics better than I do. What do you recommend?`],
            npc => [Mood.neutral, `Me?! I am but a humble discount camel seller. You're the adventurer, don't you know what to do?`],
            options => [
                `Indeed I should know, and indeed I do! I was just testing you!`,
                [
                    player => [Mood.neutral, `Of course I know what to do! I was just testing you!`],
                    npc => [
                        Mood.neutral,
                        `That is reassuring to hear. Too often one meets brainless adventurers whose solution to every problem is to hack, maim and murder.`,
                    ],
                    npc => [Mood.neutral, `I'm glad to know you're not of that ilk.`],
                    ...anythingElse,
                ],
                `Perhaps I should know, but offered advice should never be shunned.`,
                [
                    player => [Mood.neutral, `Perhaps I should know, but offered advice should never be shunned.`],
                    npc => [Mood.neutral, `The state of adventurers today. They need everything spelled out for them.`],
                    npc => [Mood.neutral, `What, you want me to put a little note in your quest journal?`],
                    npc => [
                        Mood.neutral,
                        `But fine, I'll give you a hint. Try and see if you can get the gangs to agree to a truce by offering them each a token gift as an act of reconciliation.`,
                    ],
                    npc => [Mood.neutral, `If that fails to work, you must consider trying to influence the gangs from within.`],
                    ...anythingElse,
                ],
            ],
        ],
    ],
];

const theWeather: DialogueTree = [
    player => [Mood.quiz, `Lovely day isn't it?`],
    npc => [Mood.shifty, `It's a beautiful day today, but word has it that it will rain tomorrow.`],
    player => [Mood.shifty, `Really?`],
    // UNVERIFIED (RW-1): "Gielinor" is Old School's transcript alone. A film of 2006 or 2007 would settle it
    npc => [Mood.laugh, `No! When have you ever known it to rain here in Gielinor?`],
    player => [Mood.neutral, `Oh. Anyway...`],
    ...anythingElse,
];

export default {
    pluginId: 'rs:ali_the_camel_man',
    hooks: [
        plainTalk('rs:ali_the_camel_man', [
            npc => [Mood.neutral, `Welcome to my discount camel store. Can I help you with anything?`],
            (options, tag_CAMEL_STORE) => [
                `A discount camel store?`,
                theStore,
                `Tell me about this town.`,
                theTown,
                `Lovely day isn't it?`,
                theWeather,
            ],
        ]),
    ],
};
