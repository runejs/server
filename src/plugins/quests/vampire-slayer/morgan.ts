import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, Stage, stageOf } from './stages';

/**
 * Morgan in Draynor Village: 2004scape's morgan.rs2, with the Blue Moon Inn that recording 3275 and 2009scape's
 * MorganDialogue have after the rework.
 */
const seekHelp = (player: Player): DialogueTree => [
    morgan => [
        Mood.neutral,
        `I think first you should seek help. I have a friend who is a retired vampire hunter, his name is Dr. Harlow. He may be able to give you some tips. He can normally be found in the Blue Moon Inn in Varrock, he's a bit of`,
    ],
    morgan => [Mood.quiz, `an old soak these days. Mention his old friend Morgan, I'm sure he wouldn't want me killed by a vampire.`],
    execute(() => player.setQuestProgress(QUEST_ID, Stage.started)),
    player => [Mood.neutral, `I'll look him up then.`],
];

const start = (player: Player): DialogueTree => [
    morgan => [Mood.shock, `Please please help us, bold adventurer!`],
    player => [Mood.quiz, `What's the problem?`],
    morgan => [
        Mood.shock,
        `Our little village has been dreadfully ravaged by an evil vampire! He lives in the basement of the manor to the north, we need someone to get rid of him once and for all!`,
    ],
    options => [
        `No, vampires are scary!`,
        [player => [Mood.shock, `No, vampires are scary!`], morgan => [Mood.sad, `I don't blame you.`]],
        `Ok, I'm up for an adventure.`,
        [player => [Mood.neutral, `Okay, I'm up for an adventure.`], ...seekHelp(player)],
        `Have you got any tips on killing the vampire?`,
        [player => [Mood.quiz, `Have you got any tips on killing the vampire?`], ...seekHelp(player)],
    ],
];

const stillWorking: DialogueTree = [
    morgan => [Mood.happy, `How are you doing with the quest?`],
    player => [Mood.confused, `I'm still working on it.`],
    morgan => [Mood.shock, `Please hurry! Every day we live in fear that we will be the vampire's next victim!`],
];

const slain: DialogueTree = [
    player => [Mood.happy, `I have slain the foul creature!`],
    morgan => [Mood.neutral, `Thank you, thank you! You will always be a hero in our village!`],
];

export const talkToMorgan: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const tree = stage === 'complete' ? slain : stage === Stage.notStarted ? start(player) : stillWorking;
    await dialogue([player, { npc, key: 'morgan' }], tree);
};
