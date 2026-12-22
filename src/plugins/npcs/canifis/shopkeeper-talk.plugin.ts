import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What Canifis' shopkeepers say: Lost City 377's rufus.rs2, barker.rs2 and fidelio.rs2, whose words the OSRS wiki's
 * transcripts have too. Trade is the shops plugin's.
 */

const rufus = (shop: DialogueTree): DialogueTree => [
    player => [Mood.happy, `Hi!`],
    keeper => [
        Mood.happy,
        `Grrreetings frrriend! Welcome to my worrrld famous food emporrrium! All my meats are so frrresh you'd swear you killed them yourrrself!`,
    ],
    options => [
        `Why do you only sell meats?`,
        [
            player => [Mood.quiz, `Why do you only sell meats?`],
            keeper => [Mood.confused, `What? Why, what else would you want to eat? What kind of lycanthrrrope are you anyway?`],
            player => [Mood.quiz, `...A vegetarian one?`],
            keeper => [Mood.confused, `Vegetarrrian...?`],
            player => [Mood.sad, `Never mind.`],
        ],
        `Do you sell cooked food?`,
        [
            player => [Mood.quiz, `Do you sell cooked food?`],
            keeper => [
                Mood.confused,
                `Cooked food? Who would want that? You lose all the flavourrr of the meat when you can't taste the blood!`,
            ],
        ],
        `Can I buy some food?`,
        [player => [Mood.quiz, `Can I buy some food?`], keeper => [Mood.happy, `Cerrrtainly!`], ...shop],
    ],
];

const barker = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `You are looking for clothes, yes? You look at my products! I have very many nice clothes, yes?`],
    options => [
        `Yes, please.`,
        [player => [Mood.neutral, `Yes, please.`], ...shop],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`], keeper => [Mood.sad, `Unfortunate for you, yes? Many bargains, won't find elsewhere!`]],
    ],
];

const fidelio = (shop: DialogueTree): DialogueTree => [
    player => [Mood.happy, `Hello there.`],
    keeper => [
        Mood.neutral,
        `H-hello. You l-look like a s-stranger to these p-parts. Would you l-like to buy something? I h-have some s- special offers at the m-minute...some s-sample bottles for s-storing s-snail slime.`,
    ],
    options => [
        `Yes, please.`,
        [player => [Mood.neutral, `Yes, please.`], ...shop],
        `No thanks.`,
        [
            player => [Mood.neutral, `No thanks.`],
            keeper => [
                Mood.sad,
                `(sigh) Th-that's okay. Nobody ever w-wants to buy my wares. Oh, s-sure, if it was food or c-clothes they would though!`,
            ],
        ],
        `Why are your prices so high?`,
        [
            player => [Mood.angry, `Why are your prices so high?`],
            keeper => [
                Mood.sad,
                `As you p-probably know, the h-humans hate our kind and k-keep us trapped here. To get my s-stocks I have to sneak into the human lands in s-secret!`,
            ],
            keeper => [Mood.sad, `All the s-secrecy and d-danger has played h-havoc with my nerves!`],
            player => [Mood.angry, `But all your stuff is overpriced junk!`],
            keeper => [Mood.angry, `N-not at all! They are v-valuable human artefacts smuggled here at g-great personal risk!`],
        ],
    ],
];

const plugin: ContentPlugin = {
    pluginId: 'rs:canifis_shopkeeper_talk',
    hooks: [shopkeeperTalk('rs:rufus', rufus), shopkeeperTalk('rs:barker', barker), shopkeeperTalk('rs:fidelio', fidelio)],
};

export default plugin;
