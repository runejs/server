import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';
import { plainTalk } from '../talk/plain-talk';

/**
 * The fairies of Zanaris, who have talked since 27 February 2006, one of seven things at random, and Jukat with his dragon swords.
 * The words are the OSRS wiki's Transcript:Fairy (rev 14986158) and Jukat (14295516); Jukat's moods are Lost City 377's.
 *
 * UNVERIFIED (MT-20): no source gives the fairies' faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const FAIRY: DialogueTree[] = [
    [
        npc => [
            face,
            `Have you got any idea where Burthorpe is? The co-ordinator says I need to go there and paint all the leaves yellow, but I've never heard of that place!`,
        ],
    ],
    [npc => [face, `Be careful when you pick mushrooms near the strange ruins to the south. Some of them will try to eat you!`]],
    [
        npc => [face, `Err, hello. Do you have any idea what a Winter Fairy actually does?`],
        player => [face, `No, no idea at all.`],
        npc => [face, `Oh, pity. Neither do I, but I'm supposed to be one this week.`],
    ],
    [npc => [face, `Sorry, I can't talk I'm looking for Sarah-Jane!`]],
    [
        npc => [face, `Is your name Freddie, and are you loosing your teeth?`],
        player => [face, `Err, no. I'm afraid not.`],
        npc => [face, `Oh, right.`],
        npc => [face, `You don't have any idea where I can find him do you?`],
        player => [face, `No, I don't know that either.`],
        npc => [face, `Oh, ok then. If you do find out please let me know. The co-ordinator has sent me to find him.`],
    ],
    [npc => [face, `I'm afraid I can't stop to chat. I've just been told to get ready to go to Etceteria for some reason or other!`]],
    [npc => [face, `Picking mushrooms near the forge will probably end quite badly for you.`]],
];

export default {
    pluginId: 'rs:zanaris_fairies',
    hooks: [
        plainTalk('rs:fairy', () => FAIRY[randomBetween(0, FAIRY.length - 1)]),
        shopkeeperTalk('rs:jukat', shop => [
            keeper => [Mood.neutral, `Dragon swords! Here, Dragon swords! Straight from Frenaskrae!`],
            options => [
                `Yes please.`,
                [player => [Mood.happy, `Yes please!`], ...shop],
                `No thanks, I'm just browsing.`,
                [player => [Mood.neutral, `No thanks, I'm just browsing.`]],
            ],
        ]),
    ],
};
