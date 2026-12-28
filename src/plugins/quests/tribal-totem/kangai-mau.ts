import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, Stage, TOTEM, goesFrom, isDone, stageOf } from './stages';

/**
 * Kangai Mau, in the Shrimp and Parrot at Brimhaven: kangai_mau.rs2, whose choices are off a film and more than Old School has. His words are all in a
 * later game's transcript too; the faces are Lost City's.
 */
const accepts = (player: Player): DialogueTree => [
    execute(() => goesFrom(player, Stage.notStarted, Stage.started)),
    player => [Mood.neutral, `Ok, I will get it back.`],
    kangai => [Mood.neutral, `Best of luck with that adventurer.`],
];

const whyHeHasIt = (): DialogueTree => [
    player => [Mood.quiz, `Why does he have it?`],
    kangai => [
        Mood.happy,
        `Lord Handelmort is an Ardougnese explorer which means he think he have the right to come to my tribal home, steal our stuff and put in his private museum.`,
    ],
    options => [`Ok, I will get it back.`, [leadTo(accepts)], `How can I find Handelmort's house?`, [leadTo(whereHisHouseIs)]],
];

const whereHisHouseIs = (): DialogueTree => [
    player => [Mood.neutral, `How can I find Handelmort's house? Ardougne IS a big place...`],
    kangai => [Mood.neutral, `I don't know Ardougne. You tell me.`],
    options => [`Ok, I will get it back.`, [leadTo(accepts)], `Why does he have it?`, [leadTo(whyHeHasIt)]],
];

const theMission = (): DialogueTree => [
    kangai => [
        Mood.happy,
        `I need someone to go on a mission\nto the city of Ardougne.\nThere you will find the house of Lord Handelmort.\nIn his house he has our tribal totem.`,
    ],
    kangai => [Mood.neutral, `We need it back.`],
    options => [
        `Ok, I will get it back.`,
        [leadTo(accepts)],
        `Why does he have it?`,
        [leadTo(whyHeHasIt)],
        `How can I find Handelmort's house?`,
        [leadTo(whereHisHouseIs)],
    ],
];

const inBrimhaven = (): DialogueTree => [
    player => [Mood.quiz, `And what are you doing in Brimhaven?`],
    kangai => [
        Mood.happy,
        `I looking for someone brave\nto go on important mission for me.\nSomeone skilled in thievery and sneaking about.\nI am told I can find such people in Brimhaven.`,
    ],
    options => [
        `Tell me of this mission.`,
        [player => [Mood.neutral, `Tell me of this mission.`], leadTo(theMission)],
        `Yep, I have heard there are many of that type here.`,
        [
            player => [Mood.neutral, `Yep, I have heard there are many of that type here.`],
            kangai => [Mood.sad, `Let's hope I find some help soon.`],
        ],
    ],
];

const greets = (): DialogueTree => [
    kangai => [Mood.neutral, `Hello. I Kangai Mau of the Rantuki tribe.`],
    options => [
        `And what are you doing in Brimhaven?`,
        [leadTo(inBrimhaven)],
        `I'm in search of adventure!`,
        [
            player => [Mood.happy, `I'm in search of adventure!`],
            kangai => [Mood.neutral, `Adventure is something I may be able to give.`],
            leadTo(theMission),
        ],
        `Who are the Rantuki tribe?`,
        [
            player => [Mood.quiz, `Who are the Rantuki tribe?`],
            kangai => [
                Mood.angry,
                `A proud and noble tribe of Karamja. But now we are few, as men come from across sea, steal our land, and settle on our hunting grounds.`,
            ],
            leadTo(inBrimhaven),
        ],
    ],
];

const ASKS: DialogueTree[number] = kangai => [Mood.neutral, `Have you got our totem back?`];
const notYet: DialogueTree = [ASKS, player => [Mood.sad, `No, it's not that easy.`], kangai => [Mood.angry, `Bah, you no good.`]];
const isGivenTotem: DialogueTree = [
    ASKS,
    player => [Mood.neutral, `Yes I have.`],
    kangai => [
        Mood.happy,
        `You have??? Many thanks brave adventurer! Here, have some freshly cooked Karamjan fish, caught specially by my tribe.`,
    ],
    text => `You hand over the Tribal Totem.`,
];
const afterwards: DialogueTree = [kangai => [Mood.neutral, `Many greetings esteemed thief.`], player => [Mood.neutral, `Hey.`]];

export const talkToKangaiMau = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'kangai' }], tree);
    if (isDone(player)) {
        await talks(afterwards);
    } else if (stageOf(player) === Stage.notStarted) {
        await talks(greets());
    } else if (stageOf(player) !== Stage.insideMansion || !player.inventory.has(TOTEM)) {
        await talks(notYet);
    } else if ((await talks(isGivenTotem)) && !isDone(player) && player.removeFirstItem(TOTEM) !== -1) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
