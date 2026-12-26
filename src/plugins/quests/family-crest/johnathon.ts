import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { talkAfterwards } from './gauntlets';
import { Piece, Stage, carries, isDone, setStage, stageOf } from './stages';

/** Johnathon Fitzharmon, upstairs in the Jolly Boar Inn, with a spider's poison in him: crest_johnathon.rs2. */
export const ANTIPOISON = [1, 2, 3, 4].map(doses => `rs:antipoison_${doses}`);

const isTired: DialogueTree = [johnathon => [Mood.sad, `I am so very tired... Leave me be... to rest...`]];

const intro = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Greetings. Would you happen to be Johnathon Fitzharmon?`],
    johnathon => [Mood.sad, `That... I am...`],
    player => [Mood.neutral, `I am here to retrieve your fragment of the Fitzharmon family crest.`],
    execute(() => setStage(player, Stage.spokenToJohnathon)),
    johnathon => [Mood.neutral, `The.. poison.. it is all.. too much... My head... will not... stop spinning...`],
    text => `Sweat is pouring down Johnathons' face.`,
];

const spider = (): DialogueTree => [
    johnathon => [Mood.neutral, `What... what did that spider... DO to me? I... I feel so weak... I can hardly... think at all...`],
];

const cured = (): DialogueTree => [
    johnathon => [Mood.happy, `Ooooh... thank you... Wow! That's completely cured me!`],
    johnathon => [Mood.quiz, `How can I reward you?`],
    player => [Mood.neutral, `I've come here for your piece of the Fitzharmon family crest.`],
    johnathon => [
        Mood.sad,
        `You have? Unfortunately I don't have it any more... in my attempts to slay the fiendish Chronozon, the blood demon, I lost a lot of equipment in`,
    ],
    johnathon => [Mood.sad, `our last battle when he bested me and forced me away from his den. He probably still has it now.`],
    options => [
        `So is this Chronozon hard to defeat?`,
        [leadTo(hard)],
        `Where can I find Chronozon?`,
        [leadTo(where)],
        `So how did you end up getting poisoned?`,
        [leadTo(how)],
    ],
];

const postcure = (player: Player): DialogueTree =>
    carries(player, Piece.johnathon)
        ? [player => [Mood.happy, `I have your piece of the crest!`], johnathon => [Mood.neutral, `Well done! Now return it to my father!`]]
        : [
              player => [Mood.neutral, `I'm trying to kill this demon Chronozon that you mentioned...`],
              options => [
                  `So is this Chronozon hard to defeat?`,
                  [leadTo(hard)],
                  `Where can I find Chronozon?`,
                  [leadTo(where)],
                  `Wish me luck.`,
                  [leadTo(gl)],
              ],
          ];

const hard = (): DialogueTree => [
    player => [Mood.quiz, `So is this Chronozon hard to defeat?`],
    johnathon => [
        Mood.neutral,
        `Well... you will have to be a skilled Mage to defeat him, and my powers are not good enough yet. You will need to hit him once with each of the four elemental spells of death`,
    ],
    johnathon => [Mood.neutral, `before he will be defeated.`],
    options => [
        `Where can I find Chronozon?`,
        [leadTo(where)],
        `So how did you end up getting poisoned?`,
        [leadTo(how)],
        `I will be on my way now.`,
        [leadTo(leave)],
    ],
];

const where = (): DialogueTree => [
    player => [Mood.quiz, `Where can I find Chronozon?`],
    johnathon => [Mood.angry, `The fiend has made his lair in the Wilderness below the Obelisk of Air.`],
    options => [
        `So is this Chronozon hard to defeat?`,
        [leadTo(hard)],
        `So how did you end up getting poisoned?`,
        [leadTo(how)],
        `I will be on my way now.`,
        [leadTo(leave)],
    ],
];

const how = (): DialogueTree => [
    player => [Mood.quiz, `So how did you end up getting poisoned?`],
    johnathon => [
        Mood.sad,
        `Those accursed poison spiders that surround the entrance to Chronozon's lair... I must have taken a nip from one of them as I attempted to make my escape.`,
    ],
    options => [
        `So is this Chronozon hard to defeat?`,
        [leadTo(hard)],
        `Where can I find Chronozon?`,
        [leadTo(where)],
        `I will be on my way now.`,
        [leadTo(leave)],
    ],
];

const leave = (): DialogueTree => [
    player => [Mood.neutral, `I will be on my way now.`],
    johnathon => [Mood.neutral, `My thanks for the assistance adventurer.`],
];

const gl = (): DialogueTree => [player => [Mood.neutral, `Wish me luck.`], johnathon => [Mood.neutral, `Good luck. You'll need it.`]];

const talkOf = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage < Stage.hasAvansPiece) {
        return isTired;
    }
    if (stage === Stage.hasAvansPiece) {
        return intro(player);
    }
    return stage === Stage.spokenToJohnathon ? spider() : postcure(player);
};

export const talkToJohnathon: npcInteractionActionHandler = async ({ player, npc }) => {
    if (isDone(player)) {
        await talkAfterwards(player, npc, 'chaos');
        return;
    }
    await dialogue([player, { npc, key: 'johnathon' }], talkOf(player));
};

/** The whole potion goes, whatever is left in it. */
export const antipoisonOnJohnathon: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const stage = stageOf(player);
    let answer: DialogueTree;
    if (stage === Stage.spokenToJohnathon) {
        player.removeFirstItem(item.itemId);
        setStage(player, Stage.curedJohnathon);
        answer = cured();
    } else if (stage > Stage.spokenToJohnathon) {
        answer = [johnathon => [Mood.neutral, `I'm feeling alright now, thanks.`]];
    } else {
        answer = [player => [Mood.confused, `Why would I do that?`]];
    }
    await dialogue([player, { npc, key: 'johnathon' }], answer);
};
