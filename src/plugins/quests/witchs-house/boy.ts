import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { BALL, QUEST_ID, Stage, goesFrom, isDone, stageOf } from './stages';

/** The boy outside the hedge: boy.rs2, and in a later game's transcript too; the faces Lost City's. */
const asks = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello young man.`],
    text => `The boy sobs.`,
    options => [
        `What's the matter?`,
        [
            player => [Mood.quiz, `What's the matter?`],
            boy => [
                Mood.sad,
                `I've kicked my ball over that hedge, into that garden!\nThe old lady who lives there is scary...\nShe's locked the ball in her wooden shed!\nCan you get my ball back for me please?`,
            ],
            options => [
                `Ok, I'll see what I can do.`,
                [
                    execute(() => goesFrom(player, Stage.notStarted, Stage.started)),
                    player => [Mood.neutral, `Ok, I'll see what I can do.`],
                    boy => [Mood.happy, `Thanks ${player.appearance.gender === 0 ? 'mister' : 'lady'}!`],
                ],
                `Get it back yourself.`,
                [
                    player => [Mood.angry, `Get it back yourself.`],
                    boy => [Mood.angry, `You're a meany!`],
                    text => `The boy starts crying again.`,
                ],
            ],
        ],
        `Well if you're not going to answer, I'll go.`,
        [player => [Mood.angry, `Well if you're not going to answer, I'll go.`], text => `The boy sniffs slightly.`],
    ],
];

const waits: DialogueTree = [
    boy => [Mood.quiz, `Have you got my ball back yet?`],
    player => [Mood.sad, `Not yet.`],
    boy => [Mood.angry, `Well, it's in the shed in that garden.`],
];

const isGivenBack: DialogueTree = [
    player => [Mood.neutral, `Hi, I have got your ball back. It was MUCH harder than I thought it would be.`],
    text => `You give the ball back.`,
    boy => [Mood.happy, `Thank you so much!`],
];

export const talkToBoy = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'boy' }], tree);
    if (isDone(player)) {
        await talks([boy => [Mood.happy, `Thank you for getting my ball back!`]]);
    } else if (stageOf(player) === Stage.notStarted) {
        await talks(asks(player));
    } else if (!player.inventory.has(BALL)) {
        await talks(waits);
    } else if ((await talks(isGivenBack)) && !isDone(player) && player.removeFirstItem(BALL) !== -1) {
        // The ball goes with the scroll, so that nobody is without either
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
