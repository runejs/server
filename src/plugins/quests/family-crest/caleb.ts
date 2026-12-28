import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { talkAfterwards } from './gauntlets';
import { CREST, Piece, Stage, carries, carriesOrBanks, isDone, setStage, stageOf } from './stages';

/** Caleb Fitzharmon, the cook of Catherby, who wants fish for his salad: crest_caleb.rs2. */
const FISH = ['rs:swordfish', 'rs:bass', 'rs:tuna', 'rs:salmon', 'rs:shrimps'];

const whoAreYou = (player: Player): DialogueTree => [
    caleb => [Mood.quiz, `Who are you? What are you after?`],
    options => [
        ...(stageOf(player) === Stage.spokenToDimintheis ? [`Are you Caleb Fitzharmon?`, [leadTo(areyou)]] : []),
        `Nothing, I will be on my way.`,
        [leadTo(nothing)],
        `I see you are a chef, will you cook me anything?`,
        [leadTo(chef)],
    ],
];

const areyou = (): DialogueTree => [
    player => [Mood.quiz, `Are you Caleb Fitzharmon?`],
    caleb => [Mood.confused, `Why... yes I am, but I don't believe I know you... how did you know my name?`],
    player => [Mood.neutral, `I have been sent by your father. He wishes the Fitzharmon Crest be restored.`],
    caleb => [Mood.confused, `Ah... well... hmmm... yes... I do have a piece of it anyway...`],
    options => [`Uh... what happened to the rest of it?`, [leadTo(rest)], `So can I have your bit?`, [leadTo(bit)]],
];

/** Before he has given his own piece away he says nothing of his brothers. */
const rest = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Uh... what happened to the rest of it?`],
    caleb => [
        Mood.sad,
        `Well... my brothers and I had a slight disagreement about it... we all wanted to be heir to my fathers' lands, and we each ended up with a piece of the crest.`,
    ],
    caleb => [
        Mood.sad,
        `None of us wanted to give up our rights to our brothers, so we didn't want to give up our pieces of the crest, but none of us wanted to face our father by`,
    ],
    caleb => [
        Mood.sad,
        `returning to him with an incomplete crest... We each went our seperate ways many years past, none of us seeing our father or willing to give up our fragments.`,
    ],
    ...(stageOf(player) === Stage.hasCalebsPiece
        ? [
              player => [Mood.quiz, `So do you know where I could find any of your brothers?`],
              caleb => [
                  Mood.neutral,
                  `Well, we haven't really kept in touch... what with the dispute over the crest and all... I did hear from my brother Avan a while ago though..`,
              ],
              execute(() => setStage(player, Stage.toldOfAvan)),
              caleb => [
                  Mood.neutral,
                  `He said he was on some kind of search for treasure, or gold, or something out in the desert. You might want to ask around there for him.`,
              ],
              caleb => [
                  Mood.neutral,
                  `Avan always did have expensive tastes however. You may find he is not prepared to hand over his crest piece to you as easily as I have.`,
              ],
          ]
        : []),
];

const bit = (player: Player): DialogueTree => [
    player => [Mood.quiz, `So can I have your bit?`],
    caleb => [
        Mood.neutral,
        `Well, I am the oldest son, so by the rules of chivalry, I am most entitled to be rightful bearer of the crest.`,
    ],
    player => [Mood.confused, `It's not really much use without the other fragments is it though?`],
    caleb => [
        Mood.sad,
        `Well that is true... perhaps it is time to put my pride aside... I'll tell you what: I'm struggling to complete this fish salad of mine,`,
    ],
    caleb => [
        Mood.neutral,
        `so if you will assist me in my search for the ingredients, then I will let you take my piece as reward for your assistance.`,
    ],
    player => [Mood.quiz, `So what ingredients are you missing?`],
    caleb => [Mood.neutral, `I require the following cooked fish: Swordfish, Bass, Tuna, Salmon and Shrimp.`],
    options => [
        `Ok, I will get those.`,
        [
            execute(() => setStage(player, Stage.spokenToCaleb)),
            player => [Mood.neutral, `Ok, I will get those.`],
            caleb => [Mood.happy, `You will? It would help me a lot!`],
        ],
        `Why don't you just give me the crest?`,
        [
            player => [Mood.quiz, `Why don't you just give me the crest?`],
            execute(() => setStage(player, Stage.spokenToCaleb)),
            caleb => [
                Mood.angry,
                `It's a valuable family heirloom. I think the least you can do is prove you're worthy of it before I hand it over.`,
            ],
        ],
    ],
];

const howIsTheFish = (player: Player): DialogueTree =>
    FISH.every(fish => carries(player, fish))
        ? [
              caleb => [Mood.quiz, `How is the fish collecting going?`],
              player => [Mood.neutral, `Got them all with me.`],
              text => `You exchange the fish for Caleb's piece of the crest.`,
              execute(() => {
                  setStage(player, Stage.hasCalebsPiece);
                  FISH.forEach(fish => player.removeFirstItem(fish));
                  giveOrDrop(player, { itemId: gameId(Piece.caleb), amount: 1 });
              }),
              options => [`Uh... what happened to the rest of it?`, [leadTo(rest)], `Thank you very much!`, [leadTo(thanks)]],
          ]
        : [
              caleb => [Mood.quiz, `How is the fish collecting going?`],
              player => [Mood.sad, `I didn't manage to get them all yet...`],
              caleb => [Mood.neutral, `Remember, I want the following cooked fish: Swordfish, Bass, Tuna, Salmon, and Shrimp.`],
          ];

const thanks = (): DialogueTree => [player => [Mood.happy, `Thank you very much.`], caleb => [Mood.happy, `You're welcome.`]];

const salad = (): DialogueTree => [
    caleb => [Mood.neutral, `Hello again. I'm just putting the finishing touches to my masterful salad.`],
    options => [`Uh... what happened to the rest of it?`, [leadTo(rest)], `Good luck with that then.`, [leadTo(luck)]],
];

const luck = (): DialogueTree => [
    player => [Mood.neutral, `Good luck with that then.`],
    caleb => [Mood.neutral, `Luck? LUCK? With my cooking skill, I don't really need LUCK.`],
];

const whereIsAvan = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Where did you say I could find Avan again?`],
    caleb => [
        Mood.neutral,
        `Last I heard he was on some stupid treasure hunt out in the desert somewhere. Your best bet is asking around there.`,
    ],
    ...howAreThePieces(player),
];

const howAreThePieces = (player: Player): DialogueTree => {
    const asks: DialogueTree = [caleb => [Mood.quiz, `How are you doing getting the crest pieces?`]];
    if (carries(player, CREST)) {
        return [
            ...asks,
            player => [Mood.neutral, `I've got it right here!`],
            caleb => [Mood.neutral, `Excellent work! Please take it to my father immediately.`],
        ];
    }
    // The crest in the bank holds his piece: Lost City would hand out another
    if (carriesOrBanks(player, Piece.caleb) || carriesOrBanks(player, CREST)) {
        return [...asks, leadTo(working)];
    }
    return [...asks, options => [`I am still working on it.`, [leadTo(working)], `I have lost the piece you gave me.`, [leadTo(lost)]]];
};

const working = (): DialogueTree => [
    player => [Mood.neutral, `I am still working on it.`],
    caleb => [Mood.quiz, `Then why are you wasting your time here?`],
];

const lost = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I have lost the fragment you gave me...`],
    caleb => [
        Mood.confused,
        `I have some good news for you then. One of my customers found this on their travels and recognised it as mine and returned it to me here.`,
    ],
    // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has it without "to you"
    text => `Caleb hands over his crest piece to you again.`,
    execute(() => giveOrDrop(player, { itemId: gameId(Piece.caleb), amount: 1 })),
    caleb => [Mood.neutral, `I suggest you be less careless in the future. The crest is extremely valuable, and utterly irreplaceable.`],
];

const nothing = (): DialogueTree => [player => [Mood.neutral, `Nothing, I will be on my way.`]];

const chef = (): DialogueTree => [
    player => [Mood.quiz, `I see you are a chef... Could you cook me something?`],
    caleb => [
        Mood.neutral,
        `I would, but I am very busy. I am trying to increase my reknown as one of the worlds' leading chefs by preparing a special and unique fish salad.`,
    ],
];

const talkOf = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.notStarted:
        case Stage.spokenToDimintheis:
            return whoAreYou(player);
        case Stage.spokenToCaleb:
            return howIsTheFish(player);
        case Stage.hasCalebsPiece:
            return salad();
        case Stage.toldOfAvan:
            return whereIsAvan(player);
        default:
            return howAreThePieces(player);
    }
};

export const talkToCaleb: npcInteractionActionHandler = async ({ player, npc }) => {
    if (isDone(player)) {
        await talkAfterwards(player, npc, 'cooking');
        return;
    }
    await dialogue([player, { npc, key: 'caleb' }], talkOf(player));
};
