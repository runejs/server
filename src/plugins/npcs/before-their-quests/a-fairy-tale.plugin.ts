import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { oneOf } from './one-of';

/**
 * Zanaris' queen, chef and co-ordinator and its two talking beasts, to somebody who has not begun A Fairy Tale: OSRS's Transcript:Fairy Queen, Transcript:Fairy chef,
 * Transcript:Co-ordinator, Transcript:Cow and Transcript:Sheep (Zanaris).
 *
 * UNVERIFIED (MF-188, MF-191): that OSRS's words are those of 2006 (both games have 16 of its 17 sentences, so of August 2007 or before), how often each
 * comes, and the faces; and that
 * the cow never answers a poem: "sometimes" it does in OSRS, how often is not known. A film of 2006 of any of them would settle them.
 */
const POEMS = [
    `Twinkle, twinkle little egg\nWouldn't you like to grow some legs?\nAnd run around, on grass so green\narguing with the milk and cream.`,
    `T'was brillig and the slithey toathes\nDid gyre and gimbol in the wabe\nAll mimsy were the borrowgroves\nAnd the mome raths outgrabe.`,
    `I wish I was a cow\nMy life would be so simple\nI could lie around just eating grass\nAnd wonder if I was a pimple.`,
    `How goes it, blade of grass?\nI'm glad you're not any thinner\nYou should invite your friends around\nSo I can have my dinner!`,
];

export default {
    pluginId: 'rs:before_a_fairy_tale',
    hooks: [
        plainTalk('rs:cow:3309', [
            npc => [
                Mood.neutral,
                `Hmm, interesting, there appears to be a human trying to talk to me. Is it aware that cows can't talk I wonder? Maybe if I just ignore it, it might go away.`,
            ],
            text => `The cow is studiously ignoring you.`,
        ]),
        plainTalk('rs:sheep:3310', () => [
            npc => [Mood.neutral, `Hello, I've just finished composing my latest poem. Would you like to hear it?`],
            options => [
                `Yes, please.`,
                [
                    player => [Mood.happy, `Yes, please.`],
                    npc => [Mood.happy, `Excellent! The humans an aficionado! Make yourself comfortable and I'll begin...`],
                    npc => [Mood.neutral, oneOf(POEMS)],
                ],
                `No thanks.`,
                [
                    player => [Mood.neutral, `No thanks.`],
                    npc => [Mood.angry, `Huh, the cow's right. You humans have absolutely no understanding of art!`],
                ],
            ],
        ]),
        plainTalk('rs:fairy_chef', [
            npc => [Mood.happy, `'Ello, sugar. I'm afraid I can't gossip right now, I've got a cake in the oven.`],
        ]),
        plainTalk('rs:fairy_queen', [
            options => [
                `How do crops and such survive down here?`,
                [
                    player => [Mood.quiz, `How do crops and such survive down here? Surely they need a bit of sunlight?`],
                    npc => [
                        Mood.neutral,
                        `Clearly you come from a plane dependent on sunlight. Down here, the plants grow in the aura of faerie.`,
                    ],
                ],
                `What's so good about this place?`,
                [
                    player => [Mood.quiz, `What's so good about this place?`],
                    npc => [
                        Mood.neutral,
                        `Zanaris is a meeting point of cultures. Those from many worlds converge here to exchange knowledge and goods.`,
                    ],
                ],
            ],
        ]),
        plainTalk('rs:co_ordinator', () =>
            oneOf<DialogueTree>([
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [
                        Mood.neutral,
                        `Sorry, I don't have time for idle chit-chat, I need to send a fairy to get little Freddies tooth!`,
                    ],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [Mood.neutral, `Sorry, I don't have time to talk, I need to send a Tooth Fairy to visit Sarah-Jane!`],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [
                        Mood.neutral,
                        `Sorry, I don't have time for idle chit-chat, I need to find a Winter Fairy to send to Trollheim!`,
                    ],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [Mood.neutral, `Sorry, I don't have time to stop, I need to send a Weather Fairy off to Etceteria!`],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [Mood.neutral, `Sorry, I don't have time for idle chit-chat, I need to send an Autumn Fairy off to Burthorpe!`],
                ],
            ]),
        ),
    ],
} satisfies ContentPlugin;
