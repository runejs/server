import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { talkAfterwards } from './gauntlets';
import { CREST, PERFECT_NECKLACE, PERFECT_RING, Piece, Stage, carries, carriesOrBanks, isDone, setStage, stageOf } from './stages';

/** Avan Fitzharmon among the scorpions north of Al Kharid, who is "Man" to the end in our cache: crest_man.rs2. */
const isBusy: DialogueTree = [avan => [Mood.angry, `What? Can't you see I'm busy?`], player => [Mood.neutral, `Well, sooooorry...`]];

const intro = (): DialogueTree => [
    options => [
        `Why are you hanging around in a scorpion pit?`,
        [leadTo(lurking)],
        `I'm looking for a man named Avan Fitzharmon.`,
        [leadTo(crestManAvan)],
    ],
];

const lurking = (): DialogueTree => [
    player => [Mood.quiz, `Why are you lurking around a scorpion pit?`],
    avan => [Mood.neutral, `It's a good place to find gold...`],
];

const crestManAvan = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I'm looking for a man... his name is Avan Fitzharmon.`],
    avan => [Mood.quiz, `Then you have found him. My name is Avan Fitzharmon.`],
    player => [
        Mood.neutral,
        `You have a part of your family crest. I am on a quest to retrieve all of the fragmented pieces and restore the crest.`,
    ],
    avan => [Mood.angry, `Ha! I suppose one of my worthless brothers has sent you on this quest then?`],
    player => [Mood.neutral, `No, it was your father who has asked me to do this for him.`],
    avan => [
        Mood.neutral,
        `My... my father wishes this? Then that is a different matter. I will let you have my crest shard, adventurer, but you must first do something for me.`,
    ],
    avan => [
        Mood.neutral,
        `There is a certain lady I am trying to impress. As a man of noble birth, I can not give her just any old trinket to show my devotion. What I intend to give her,`,
    ],
    avan => [
        Mood.neutral,
        `is a golden ring, embedded with the finest precious red stone available, and a necklace to match this ring. The problem however for me, is that`,
    ],
    avan => [
        Mood.neutral,
        `not just any old gold will be suitable. I seek only the purest, the most high quality of gold - what I seek, if you will, is perfect gold.`,
    ],
    avan => [
        Mood.neutral,
        `None of the gold around here is even remotely suitable in terms of quality. I have searched far and wide for the perfect gold I desire, but have had no success so`,
    ],
    avan => [
        Mood.neutral,
        `in finding it I am afraid. If you can find me my perfect gold, make a ring and necklace from it, and add rubies to them, I will`,
    ],
    avan => [Mood.neutral, `gladly hand over my fragment of the family crest to you.`],
    player => [Mood.quiz, `Can you give me any help on finding this 'perfect gold'?`],
    avan => [
        Mood.sad,
        `I thought I had found a solid lead on its whereabouts when I heard of a dwarf who is an expert on gold who goes by the name of 'Boot'.`,
    ],
    avan => [
        Mood.sad,
        `Unfortunately he has apparently returned to his home, somewhere in the mountains, and I have no idea how to find him.`,
    ],
    execute(() => setStage(player, Stage.spokenToAvan)),
    player => [Mood.neutral, `Well, I'll see what I can do.`],
];

const gold = (): DialogueTree => [
    avan => [Mood.quiz, `So how are you doing getting me my perfect gold jewelry?`],
    player => [Mood.sad, `I'm still after that 'perfect gold'.`],
    avan => [
        Mood.sad,
        `I know how you feel... for such a long time I have searched and searched for the elusive perfect gold... I thought I had gotten a good lead on finding it`,
    ],
    avan => [
        Mood.sad,
        `when I heard talk of a dwarven expert on gold named Boot some time back, but unfortunately for me, he has returned to his mountain home, which I cannot find.`,
    ],
];

const jewelry = (player: Player): DialogueTree =>
    carries(player, PERFECT_RING) && carries(player, PERFECT_NECKLACE)
        ? [
              avan => [Mood.quiz, `So how are you doing getting me my perfect gold jewelry?`],
              player => [Mood.neutral, `I have the ring and necklace right here.`],
              text => `You hand Avan the perfect gold ring and necklace.`,
              execute(() => {
                  setStage(player, Stage.hasAvansPiece);
                  player.removeFirstItem(PERFECT_RING);
                  player.removeFirstItem(PERFECT_NECKLACE);
                  giveOrDrop(player, { itemId: gameId(Piece.avan), amount: 1 });
              }),
              avan => [
                  Mood.happy,
                  `These... these are exquisite! EXACTLY what I was searching for all of this time! Please, take my crest fragment!`,
              ],
              avan => [
                  Mood.neutral,
                  `Now, I suppose you will be wanting to find my brother Johnathon who is in possession of the final piece of the family's crest?`,
              ],
              player => [Mood.neutral, `That's correct.`],
              leadTo(crestAvanJohnathon),
          ]
        : [
              avan => [Mood.quiz, `So how are you doing getting me my perfect gold jewelry?`],
              player => [
                  Mood.neutral,
                  `I have spoken to Boot the dwarf about the location of 'perfect gold' but haven't managed to make you your jewelry yet.`,
              ],
              avan => [
                  Mood.neutral,
                  `Well, I won't entrust you with my piece of the crest until you have brought me a necklace of perfect gold with a red precious stone, and a perfect gold ring to match.`,
              ],
          ];

/** His piece is not to be had again before Johnathon has been spoken to: Lost City's. */
const where = (): DialogueTree => [
    player => [Mood.quiz, `Where did you say I could find your brother Johnathon again?`],
    leadTo(crestAvanJohnathon),
];

const crestAvanJohnathon = (): DialogueTree => [
    avan => [
        Mood.neutral,
        `Well, the last I heard of my brother Johnathon, he was studying the magical arts, and trying to hunt some demon or other out in The Wilderness.`,
    ],
    avan => [
        Mood.neutral,
        `Unsurprisingly, I do not believe he is doing a particularly good job of things, and spends most of his time recovering from his injuries in`,
    ],
    avan => [Mood.neutral, `some tavern or other near the edge of The Wilderness. You'll probably find him still there.`],
    player => [Mood.happy, `Thanks Avan.`],
];

const pieces = (player: Player): DialogueTree => {
    const asks: DialogueTree = [avan => [Mood.neutral, `Greetings again, adventurer. How are you doing on retrieving the crest pieces?`]];
    if (carries(player, CREST)) {
        return [
            ...asks,
            player => [Mood.neutral, `I have assembled all of the pieces!`],
            avan => [Mood.neutral, `Very well done adventurer! Now please return it to my father!`],
        ];
    }
    if (carriesOrBanks(player, Piece.avan) || carriesOrBanks(player, CREST)) {
        return [...asks, leadTo(working)];
    }
    return [...asks, options => [`I am still working on it.`, [leadTo(working)], `I have lost the fragment you gave me.`, [leadTo(lost)]]];
};

const working = (): DialogueTree => [
    player => [Mood.neutral, `I am still working on it.`],
    avan => [Mood.neutral, `I hope you succeed for my father's sake.`],
];

const lost = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I have lost the fragment that you gave me...`],
    avan => [
        Mood.confused,
        `I have a confession myself adventurer... I did not fully trust you with the actual part of my family's crest before, and gave you a worthless replica before...`,
    ],
    avan => [
        Mood.neutral,
        `In hindsight, it seems I was right. I will give you the real piece now, but PLEASE try not to lose it; it is a priceless family heirloom.`,
    ],
    execute(() => giveOrDrop(player, { itemId: gameId(Piece.avan), amount: 1 })),
];

const talkOf = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage <= Stage.toldOfAvan) {
        return isBusy;
    }
    switch (stage) {
        case Stage.spokenToGemTrader:
            return intro();
        case Stage.spokenToAvan:
            return gold();
        case Stage.spokenToBoot:
            return jewelry(player);
        case Stage.hasAvansPiece:
            return where();
        default:
            return pieces(player);
    }
};

export const talkToAvan: npcInteractionActionHandler = async ({ player, npc }) => {
    if (isDone(player)) {
        await talkAfterwards(player, npc, 'goldsmithing');
        return;
    }
    await dialogue([player, { npc, key: 'avan' }], talkOf(player));
};
