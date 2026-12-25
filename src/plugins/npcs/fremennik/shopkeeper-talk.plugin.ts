import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * The shopkeepers of Miscellania's new caves (Royal Trouble, 22 May 2006) and of Lunar Isle (24 July 2006), spoken to:
 * the OSRS wiki's transcripts, standard dialogue, as after their quests; Baba Yaga takes everyone for the stranger they
 * are until Lunar Diplomacy is done, and her spell of a later year is left out. Trade is the shops plugin's.
 *
 * UNVERIFIED (MF-61): the moods are ours; the transcripts give none. Recordings of them would settle them.
 */

// Transcript:Halla (rev 15006537)
const halla = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Welcome to Miscellania's first clothing store! We sell clothing made especially for Fremenniks and Dwarves.`],
    keeper => [Mood.quiz, `Can I help you with anything, Your Royal Highness?`],
    options => [
        `I'd like to look at what you have for sale.`,
        [player => [Mood.neutral, `I'd like to look at what you have for sale.`], ...shop],
        `No thank you, I'm fine.`,
        [player => [Mood.neutral, `No thank you, I'm fine.`]],
        `What's it like living down here?`,
        [
            player => [Mood.quiz, `What's it like living down here?`],
            keeper => [Mood.neutral, `It's very spacious down here. One of the dwarves said that the caves go on for miles!`],
            keeper => [
                Mood.neutral,
                `The only problem I find is that the lighting's not very good, which means I make mistakes when cutting cloth.`,
            ],
        ],
    ],
];

// Transcript:Finn (rev 15006542)
const finn = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Can I help you, Your Royal Highness?`],
    options => [
        `Yes please. What are you selling?`,
        [player => [Mood.quiz, `Yes please. What are you selling?`], ...shop],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
        `What's it like living down here?`,
        [
            player => [Mood.quiz, `What's it like living down here?`],
            keeper => [Mood.neutral, `A lot drier in the winter than it is above ground.`],
        ],
    ],
];

// Transcript:Osvald (rev 15006543)
const osvald = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Welcome to the Miscellania food store. We've only opened recently.`],
    keeper => [Mood.quiz, `Would you like to buy anything, Your Royal Highness?`],
    options => [
        `Could you show me what you have for sale?`,
        [player => [Mood.quiz, `Could you show me what you have for sale?`], ...shop],
        `No thank you, I don't need food just now.`,
        [player => [Mood.neutral, `No thank you, I don't need food just now.`]],
        `What's it like living down here?`,
        [
            player => [Mood.quiz, `What's it like living down here?`],
            keeper => [Mood.neutral, `The town's thriving. I'm sure it'll soon be as busy as Rellekka!`],
        ],
    ],
];

// Transcript:Runa (rev 15027230)
const runa = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Would you like to try some fine Miscellanian ale, Your Royal Highness?`],
    keeper => [Mood.neutral, `Well, I say Miscellanian, but it's actually brewed on the mainland.`],
    keeper => [Mood.quiz, `Would you like to try some anyway?`],
    options => [
        `Yes, please.`,
        [player => [Mood.neutral, `Yes, please.`], ...shop],
        `No, thank you.`,
        [player => [Mood.neutral, `No, thank you.`]],
        `What's it like living down here?`,
        [
            player => [Mood.quiz, `What's it like living down here?`],
            keeper => [Mood.neutral, `Business is booming!`],
            keeper => [Mood.neutral, `Now, if only I hadn't taken a loss with the beer I sold to those teenagers.`],
        ],
    ],
];

// Transcript:Baba Yaga (rev 15007660)
const babaYaga = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    keeper => [Mood.quiz, `Ah, a stranger to our island. How can I help?`],
    options => [
        `Have you got anything to trade?`,
        [...shop],
        `It's a very interesting house you have here.`,
        [
            player => [Mood.quiz, `It's a very interesting house you have here. Does he have a name?`],
            keeper => [Mood.neutral, `Why of course. It's Berty.`],
            player => [Mood.quiz, `Berty? Berty the Chicken leg house?`],
            keeper => [Mood.neutral, `Yes.`],
            player => [Mood.quiz, `May I ask why?`],
            keeper => [Mood.neutral, `It just has that certain ring to it, don't you think? Beeerteeee!`],
            player => [Mood.neutral, `You're ins...`],
            keeper => [Mood.neutral, `Insane? Very.`],
        ],
        `I'm good, thanks, bye.`,
        [player => [Mood.neutral, `I'm good thanks, bye.`]],
    ],
];

// Transcript:Melana Moonlander (rev 15344371)
const melana = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    keeper => [Mood.quiz, `Hi. Welcome to the general store. How might I help you?`],
    options => [
        `What can you sell me?`,
        [player => [Mood.quiz, `What can you sell me?`], ...shop],
        `I have a question...`,
        [
            player => [Mood.neutral, `I have a question...`],
            keeper => [Mood.neutral, `About magic of course.`],
            player => [Mood.quiz, `Sorry?`],
            keeper => [Mood.neutral, `I said about magic of course. You know, in response to your question.`],
            player => [Mood.neutral, `But I didn't ask anything yet.`],
            keeper => [Mood.neutral, `Yes, but you were thinking of asking me how I was floating.`],
            player => [Mood.neutral, `That's true!`],
            player => [Mood.quiz, `How could you possibly know that?`],
            keeper => [Mood.neutral, `Don't you realise we can read your mind.`],
            player => [Mood.quiz, `Oh, of course. How do you manage to do that?`],
            keeper => [
                Mood.neutral,
                `It's quite simple, everyone has a resonance that is responded to by the moon. This resonance changes depending on what we are thinking. You can tune yourself in to listen to this resonance with practice - it's a life long quest for the members of the Moon Clan, but its especially easy to read with outsiders like yourself, as you are far louder and unguarded.`,
            ],
            player => [Mood.neutral, `I see. I best be careful with what I think of then.`],
            player => [Mood.neutral, `...`],
            player => [Mood.neutral, `...`],
            keeper => [Mood.neutral, `That's disgusting!`],
            player => [Mood.neutral, `Sorry.`],
        ],
        `I'm good thanks, bye.`,
        [player => [Mood.neutral, `I'm good thanks, bye.`]],
    ],
];

// Transcript:Rimae Sirsalis (rev 15023691)
const rimae = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    keeper => [Mood.quiz, `Welcome to the clothes store. How might I help you?`],
    options => [
        `What can you sell me?`,
        [...shop],
        `It's a very interesting island you have here.`,
        [
            player => [Mood.neutral, `It's a very interesting island you have here.`],
            keeper => [Mood.neutral, `Why thank you. It's been our haven for a great many generations.`],
            player => [Mood.neutral, `Everything seems to have a magical feel to it.`],
            keeper => [
                Mood.neutral,
                `Of course. We integrate magic into all areas of our lives. It is a part of everyone, so why deny it? It's best to make the most of this innate gift we have all been given.`,
            ],
            player => [Mood.quiz, `What sort of things do you use your magic for?`],
            keeper => [
                Mood.neutral,
                `Take a look around. We use it in our day to day lives, from making a cup of tea, to travelling around the island. You see our ancestors were the ones that found the first rune essence and put it to use! The various factions were eventually created, with people having different ideas on how the essence should be used (or not in some cases!)`,
            ],
            player => [Mood.quiz, `What has kept you so secluded on this island?`],
            keeper => [
                Mood.neutral,
                `It may be a bit beyond you, but although magic comes from within, we are all very strongly linked to the moon and the effects it has on us cannot be denied!`,
            ],
            player => [Mood.quiz, `It can't?`],
            keeper => [
                Mood.neutral,
                `Of course not. This very island has a great link to our moon, which helps us understand ourselves - especially our dreams, which is the path to understanding magic.`,
            ],
            player => [Mood.neutral, `I think I will just have to take your word on that.`],
        ],
        `I'm good thanks, bye.`,
        [player => [Mood.neutral, `I'm good thanks, bye.`]],
    ],
];

export default {
    pluginId: 'rs:fremennik_shopkeeper_talk',
    hooks: [
        shopkeeperTalk('rs:halla:3921', halla),
        shopkeeperTalk('rs:finn', finn),
        shopkeeperTalk('rs:osvald', osvald),
        shopkeeperTalk('rs:runa', runa),
        shopkeeperTalk('rs:baba_yaga', babaYaga),
        shopkeeperTalk('rs:melana_moonlander', melana),
        shopkeeperTalk('rs:rimae_sirsalis', rimae),
    ],
} as ContentPlugin;
