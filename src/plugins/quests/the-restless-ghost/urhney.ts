import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { AMULET, QUEST_ID, Stage, ownsAnywhere, pastStage, stageOf } from './stages';

/**
 * Father Urhney in his shack in the west of Lumbridge swamp: the 2006 rework's lines (OSRS wiki transcript), the
 * lost-amulet exchange as recording 101 has it (rune-js-research), and 2004scape's moods.
 */
const friendly: DialogueTree = [
    player => [Mood.neutral, `Well, that's friendly.`],
    urhney => [Mood.angry, `I SAID go AWAY.`],
    player => [Mood.neutral, `Okay, okay... sheesh, what a grouch.`],
];

const repossess: DialogueTree = [
    player => [Mood.neutral, `I've come to repossess your house.`],
    urhney => [Mood.shock, `Under what grounds???`],
    options => [
        `Repeated failure on mortgage repayments.`,
        [
            player => [Mood.neutral, `Repeated failure on mortgage repayments.`],
            urhney => [Mood.angry, `What?`],
            urhney => [Mood.angry, `But... I don't have a mortgage! I built this house myself!`],
            player => [Mood.neutral, `Sorry. I must have got the wrong address. All the houses look the same around here.`],
            urhney => [Mood.angry, `What? What houses? What ARE you talking about???`],
            player => [Mood.neutral, `Never mind.`],
        ],
        `I don't know. I just wanted this house.`,
        [
            player => [Mood.sad, `I don't know. I just wanted this house...`],
            urhney => [Mood.angry, `Oh... go away and stop wasting my time!`],
        ],
    ],
];

const theGhost = (player: Player): DialogueTree => [
    player => [Mood.neutral, `He's got a ghost haunting his graveyard.`],
    urhney => [Mood.angry, `Oh, the silly fool.`],
    urhney => [Mood.angry, `I leave town for just five months, and ALREADY he can't manage.`],
    urhney => [Mood.sad, `(sigh)`],
    urhney => [
        Mood.neutral,
        `Well, I can't go back and exorcise it. I vowed not to leave this place. Until I had done a full two years of prayer and meditation.`,
    ],
    urhney => [Mood.neutral, `Tell you what I can do though; take this amulet.`],
    execute(() => {
        giveOrDrop(player, { itemId: gameId(AMULET), amount: 1 });
        player.setQuestProgress(QUEST_ID, Stage.spokenUrhney);
    }),
    text => `Father Urhney hands you an amulet.`,
    urhney => [Mood.neutral, `It is an Amulet of Ghostspeak.`],
    urhney => [
        Mood.neutral,
        `So called, because when you wear it you can speak to ghosts. A lot of ghosts are doomed to be ghosts because they have left some important task uncompleted.`,
    ],
    urhney => [
        Mood.neutral,
        `Maybe if you know what this task is, you can get rid of the ghost. I'm not making any guarantees mind you, but it is the best I can do right now.`,
    ],
    player => [Mood.happy, `Thank you. I'll give it a try!`],
];

const aereckSentMe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Father Aereck sent me to talk to you.`],
    urhney => [Mood.neutral, `I suppose I'd better talk to you then. What problems has he got himself into this time?`],
    options => [
        `He's got a ghost haunting his graveyard.`,
        theGhost(player),
        `You mean he gets himself into lots of problems?`,
        [
            player => [Mood.quiz, `You mean he gets himself into lots of problems?`],
            urhney => [Mood.neutral, `Yeah. For example, when we were trainee priests he kept on getting stuck up bell ropes.`],
            urhney => [Mood.angry, `Anyway. I don't have time for chitchat. What's his problem THIS time?`],
            ...theGhost(player),
        ],
    ],
];

const stillHasAmulet = (player: Player): DialogueTree => [
    player => [Mood.happy, `I've lost the Amulet of Ghostspeak.`],
    text => `Father Urhney sighs.`,
    // UNVERIFIED (CQ-121): his answers to one who has not lost it, and with them that it can be said while one has it: both games have both, so August
    // 2007 had. The words on the bank are RuneScape's.
    urhney =>
        player.inventory.has(AMULET) || player.equipment.has(AMULET)
            ? [Mood.angry, `What are you talking about? I can see you've got it with you!`]
            : [Mood.angry, `Why do you insist on wasting my time? Has it even occurred to you to look in your bank? Now go away!`],
];

const lostAmulet = (player: Player): DialogueTree => [
    player => [Mood.happy, `I've lost the Amulet of Ghostspeak.`],
    text => `Father Urhney sighs.`,
    ...(player.inventory.hasSpace()
        ? ([
              urhney => [
                  Mood.angry,
                  `How careless can you get? Those things aren't easy to come by you know! It's a good job I've got a spare.`,
              ],
              execute(() => player.giveItem(AMULET)),
              text => `Father Urhney hands you an amulet of ghostspeak.`,
              urhney => [Mood.angry, `Be more careful this time.`],
              player => [Mood.neutral, `Okay, I'll try to be.`],
          ] as DialogueTree)
        : ([
              urhney => [
                  Mood.angry,
                  `How careless can you get? Those things aren't easy to come by you know! Now clear some space in your inventory and I'll give you another one.`,
              ],
          ] as DialogueTree)),
];

export const talkToUrhney: npcInteractionActionHandler = ({ player, npc }) => {
    const choices: (string | DialogueTree)[] = [`Well, that's friendly.`, friendly];
    if (stageOf(player) === Stage.started) {
        choices.push(`Father Aereck sent me to talk to you.`, aereckSentMe(player));
    } else if (pastStage(player, Stage.spokenUrhney)) {
        choices.push(`I've lost the Amulet of Ghostspeak.`, ownsAnywhere(player, AMULET) ? stillHasAmulet(player) : lostAmulet(player));
    }
    choices.push(`I've come to repossess your house.`, repossess);
    dialogue([player, { npc, key: 'urhney' }], [urhney => [Mood.angry, `Go away! I'm meditating!`], options => choices]);
};
