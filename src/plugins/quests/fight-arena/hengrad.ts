import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Mood } from '@plugins/quests/mesanim';
import { announceScorpionFight, letOutScorpion } from './arena';
import { OUT_TO_FIGHT } from './cutscenes';
import { Stage, stageOf, wearsKhazardArmour } from './stages';

/**
 * Hengrad, who shares the player's cell: 377's `[apnpc1,hengrad]`, talked to through the bars from outside. To a
 * player locked up with him he talks until the guard comes and takes the player out to the scorpion.
 */
export const talkToHengrad: npcInteractionActionHandler = async ({ player, npc }) => {
    const hengrad = { npc, key: 'hengrad' };
    const stage = stageOf(player);
    if (stage === Stage.sentToJail) {
        const talked = await dialogue(
            [player, hengrad],
            [
                player => [Mood.quiz, `Are you ok stranger?`],
                hengrad => [Mood.neutral, `I'm fine thanks.`],
                hengrad => [Mood.quiz, `So Khazard got his hands on you too?`],
                player => [Mood.sad, `I'm afraid so.`],
                hengrad => [Mood.neutral, `If you're lucky you may last as long as me.`],
                player => [Mood.quiz, `How long have you been here?`],
                hengrad => [
                    Mood.sad,
                    `I've been in Khazard's prisons ever since I can remember. I was a child when his men kidnapped me. My whole life has been spent killing and fighting, all in the hope that one day I might escape.`,
                ],
                player => [Mood.sad, `Don't give up.`],
                hengrad => [Mood.happy, `Thanks friend.`],
                hengrad => [Mood.shifty, `Wait.. sshh, the guard is coming. Looks like you'll be going into the arena. Good luck friend.`],
            ],
        );
        if (!talked || (await playCutscene(player, OUT_TO_FIGHT)) !== 'finished' || stageOf(player) !== Stage.sentToJail) {
            return;
        }
        if (await announceScorpionFight(player)) {
            await letOutScorpion(player);
        }
        return;
    }
    // 377: "you can't access the cells between being sent there and defeating bouncer"
    if (stage >= Stage.defeatedScorpion) {
        await dialogue(
            [player, hengrad],
            [
                player => [Mood.neutral, `Hello again.`],
                hengrad => [
                    Mood.shifty,
                    `I don't know how you managed to escape the arena, but you may not be as lucky next time. Get out of here while you can.`,
                ],
            ],
        );
        return;
    }
    const disguised: DialogueTree = wearsKhazardArmour(player)
        ? [
              hengrad => [Mood.shifty, `You're not a real guard. I've been in here long enough to know that. What's your business?`],
              player => [Mood.neutral, `I've been sent to rescue Sir Servil and his son.`],
          ]
        : [];
    await dialogue(
        [player, hengrad],
        [
            player => [Mood.quiz, `Do you know a Justin or Jeremy Servil?`],
            ...disguised,
            hengrad => [
                Mood.neutral,
                `I've seen them in here, although they don't look up to much. My advice to you is to leave before you end up in a cell too.`,
            ],
        ],
    );
};
