import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { isNpc } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { Mood } from '@plugins/quests/mesanim';
import { generalComesOn, sentToTheCells } from './arena';
import { GENERAL_KHAZARD, SKULL, Stage, stageOf, wearsKhazardArmour } from './stages';

/**
 * General Khazard in his arena: 377's `[opnpc1,general_khazard]`. His set pieces (the bargain after the ogre, his
 * pet's death, his attack) are the arena's.
 */
export const talkToGeneral: npcInteractionActionHandler = async ({ player, npc }) => {
    const general = { npc, key: 'general' };
    switch (stageOf(player)) {
        case Stage.defeatedGeneral:
        case Stage.completeDefeatedGeneral:
            await dialogue(
                [player, general],
                [
                    player => [Mood.shock, `I thought I was rid of you!`],
                    general => [SKULL, `You might not believe it young one, but you can't kill that which is already dead.`],
                ],
            );
            return;
        case Stage.freedServils:
            await dialogue(
                [player, general],
                [player => [Mood.neutral, `Hello.`], general => [SKULL, `You killed my pet, and yet still you dare to speak to me?`]],
            );
            await generalComesOn(player, npc);
            return;
        case Stage.sentToJail:
        case Stage.defeatedScorpion:
            await dialogue(
                [player, general],
                [player => [Mood.neutral, `Hello.`], general => [SKULL, `How dare you speak to me, you are a slave of this arena now.`]],
            );
            return;
        case Stage.defeatedOgre:
            await sentToTheCells(player, [
                player => [Mood.neutral, `I have come to demand the release of Sir Servil and his son.`],
                general => [SKULL, `Why would I give them up, those two men are my property now.`],
            ]);
            return;
        default:
            await dialogue(
                [player, general],
                wearsKhazardArmour(player)
                    ? [
                          player => [Mood.quiz, `General Khazard?`],
                          general => [SKULL, `What do you want guard? I'm a busy man.`],
                          player => [Mood.neutral, `Of course sir.`],
                          general => [
                              SKULL,
                              `In the last two hundred years, I have survived all horrors imaginable. Now it is my turn to cover this land in darkness. One day you shall see, all will quake on hearing my name.`,
                          ],
                          general => [SKULL, `Now leave me.`],
                      ]
                    : [
                          general => [SKULL, `Who dares enter my home? You? A feeble traveller?`],
                          player => [Mood.angry, `Feeble?!`],
                          general => [SKULL, `Get out! Whoever let you in shall be severely punished for this.`],
                      ],
            );
    }
};

/** 377's npc_combat.rs2: the General is not to be fought until he sets on the player after Bouncer. */
setAttackRule('fight-arena', (player, target) =>
    isNpc(target) && target.key === GENERAL_KHAZARD && stageOf(player) < Stage.freedServils
        ? `I don't have time. I'm here to rescue Sir Servil and Jeremy.`
        : undefined,
);
