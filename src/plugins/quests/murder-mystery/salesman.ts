import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Poison, isDone, isUnderWay, learnsOfPoison } from './case';
import { PUNGENT_POT } from './evidence';

/** The poison salesman of Seers' Village's inn, of whom all six have bought: poison_salesman.rs2. UNVERIFIED (MT-89). */
const ofHisPoison: DialogueTree = [
    player => [Mood.neutral, `Patented Multi Purpose Poison?`],
    salesman => [Mood.neutral, `Aaaaah... a miracle of modern apothecaries!`],
    salesman => [
        Mood.happy,
        `This exclusive concoction has been tested on all known forms of life and been proven to kill them all in varying dilutions from cockroaches to king dragons!`,
    ],
    salesman => [
        Mood.happy,
        `So incredibly versatile, it can be used as pest control, a cleansing agent, drain cleaner, metal polish and washes whiter than white,`,
    ],
    salesman => [
        Mood.happy,
        `all with our uniquely fragrant concoction that is immediately recognisable across the land as Peter Potter's Patented Poison potion!!!`,
    ],
    text => `The salesman stops for breath.`,
    salesman => [
        Mood.neutral,
        `I'd love to sell you some but I've sold out recently. That's just how good it is! Three hundred and twenty eight people in this area alone cannot be wrong!`,
    ],
    salesman => [Mood.neutral, `Nine out of Ten poisoners prefer it in controlled tests!`],
    salesman => [Mood.neutral, `Can I help you with anything else?`],
    salesman => [
        Mood.neutral,
        `Perhaps I can take your name and add it to our mailing list of poison users? We will only send you information related to the use of poison and other Peter Potter Products!`,
    ],
    player => [Mood.confused, `Uh... no, it's ok. Really.`],
];
const whoBoughtIt = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Who did you sell Poison to at the house?`],
    salesman => [
        Mood.happy,
        `Well, Peter Potter's Patented Multi Purpose Poison is a product of such obvious quality that I am glad to say I managed to sell a bottle to each of the Sinclairs!`,
    ],
    salesman => [
        Mood.happy,
        `Anna, Bob, Carol, David, Elizabeth and Frank all bought a bottle! In fact they bought the last of my supplies!`,
    ],
    execute(() => learnsOfPoison(player, Poison.sold)),
    salesman => [Mood.happy, `Maybe I can take your name and address and I will personally come and visit you when stocks return?`],
    player => [Mood.confused, `Uh... no, it's ok.`],
];
const wantsSome: DialogueTree = [
    player => [Mood.neutral, `Can I buy some Poison?`],
    salesman => [
        Mood.neutral,
        `I'm afraid I am totally out of stock at the moment after my successful trip to the Sinclairs' House the other day.`,
    ],
    salesman => [
        Mood.happy,
        `But don't worry! Our factories are working overtime to produce Peter Potter's Patented Multi Purpose Poison!`,
    ],
    salesman => [Mood.happy, `Possibly the finest multi purpose poison and cleaner yet available to the general market.`],
    salesman => [
        Mood.happy,
        `And its unique fragrance makes it the number one choice for cleaners and exterminators the whole country over!`,
    ],
];
const smellsPot: DialogueTree = [
    player => [Mood.neutral, `I have this pot I found at the murder scene...`],
    text => `You show the poison salesman the pot you found at the murder scene with the unusual smell.`,
    salesman => [
        Mood.confused,
        `Hmmm... yes, that smells exactly like my Patented Multi Purpose Poison, but I don't see how it could be. It quite clearly says on the label of all bottles`,
    ],
    salesman => [Mood.confused, `'Not to be taken internally - EXTREMELY POISONOUS'.`],
    player => [Mood.confused, `Perhaps someone else put it in his wine?`],
    salesman => [Mood.confused, `Yes... I suppose that could have happened...`],
];

/** What he has to say of the murder, at whatever stage; whoever is on The Fremennik Trials as well has a choice before it. */
export const ofTheMurder = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [salesman => [Mood.neutral, `I hear you're pretty smart to have solved the Sinclair Murder!`]];
    }
    if (!isUnderWay(player)) {
        return [salesman => [Mood.sad, `I'm afraid I'm all sold out of poison at the moment. People know a bargain when they see it!`]];
    }
    return [
        player => [Mood.neutral, `I'm investigating the murder at the Sinclair house.`],
        salesman => [
            Mood.neutral,
            `There was a murder at the Sinclair House??? That's terrible! And I was only there the other day too! They bought the last of my Patented Multi Purpose Poison!`,
        ],
        options => [
            'Patented Multi Purpose Poison?',
            ofHisPoison,
            'Who did you sell Poison to at the house?',
            whoBoughtIt(player),
            'Can I buy some Poison?',
            wantsSome,
            ...(player.inventory.has(PUNGENT_POT) ? ['I have this pot I found at the murder scene...', smellsPot] : []),
        ],
    ];
};

export const talkToSalesman = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'salesman' }], ofTheMurder(player));
};
