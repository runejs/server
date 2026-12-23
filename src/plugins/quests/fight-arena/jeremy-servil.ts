import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { freeJeremy, generalsAgreement, nextFight, ogreGoesForJustin, sentToTheCells, wellDone } from './arena';
import { CELL_KEYS, Stage, carried, stageOf, wearsKhazardArmour } from './stages';

/**
 * Jeremy Servil: in his cell (265, 377's `[apnpc1,jeremy_servil]`, talked to through the bars) and in the arena (266,
 * its `[opnpc1,jeremy_servil_arena]`). 377 gives the cell's Jeremy nothing to say before the armour; it leaves out
 * stage 13 for him too, where he is as rescued as at 12.
 *
 * His faces in the cells' and the General's aftermath are plain on films of the restored game of 2007 (NHsQfeSPUb0 at 3:35,
 * DMYjQrzmBT8 at 7:44), as Lost City guessed.
 * UNVERIFIED (FAR-4): his and the player's faces after Bouncer's death and before the General's, Lost City's guesses.
 * UNVERIFIED (FAR-5): the line in his cell once the General is dead, reused from the stage before. Films of either would settle them.
 */

const RESCUED: number[] = [Stage.freedServils, Stage.defeatedGeneral, Stage.complete, Stage.completeDefeatedGeneral];
const IN_THE_ARENA: number[] = [
    Stage.enteredOgreFight,
    Stage.defeatedOgre,
    Stage.sentToJail,
    Stage.defeatedScorpion,
    Stage.defeatedBouncer,
];
const LOOKING: number[] = [Stage.obtainedArmour, Stage.spokenDrunkGuard, Stage.givenKhaliBrew];

export const talkToJeremyInCell: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (RESCUED.includes(stage)) {
        player.sendMessage(`You've already rescued Jeremy from the fight arena.`);
        return;
    }
    if (IN_THE_ARENA.includes(stage)) {
        player.sendMessage(`Jeremy is in the arena with his father now.`);
        return;
    }
    if (!LOOKING.includes(stage)) {
        return;
    }
    if (carried(player, CELL_KEYS) > 0) {
        await freeJeremy(player, npc);
        return;
    }
    await dialogue(
        [player, { npc, key: 'jeremy' }],
        [
            player => [Mood.neutral, `Hello.`],
            jeremy => [Mood.sad, `Please Sir, don't hurt me.`],
            player => [
                Mood.neutral,
                wearsKhazardArmour(player)
                    ? `Sshh. This uniform is a disguise, I'm here to help. Where do they keep the keys?`
                    : `Sshh. I'm here to help. Where do they keep the keys?`,
            ],
            jeremy => [Mood.sad, `The guard always keeps hold of them.`],
            player => [Mood.neutral, `Don't lose heart, I'll be back.`],
        ],
    );
};

export const talkToJeremyInArena: npcInteractionActionHandler = async ({ player, npc }) => {
    const jeremy = { npc, key: 'jeremy' };
    switch (stageOf(player)) {
        case Stage.defeatedGeneral:
            await dialogue(
                [player, jeremy],
                [
                    player => [Mood.neutral, `Khazard is dead, you and your father can return to Lady Servil.`],
                    jeremy => [Mood.neutral, `Thank you, we are truly indebted to you.`],
                ],
            );
            return;
        case Stage.freedServils:
            await dialogue(
                [player, jeremy],
                [
                    player => [Mood.neutral, `You and your father should run, Khazard's interest is in me now.`],
                    jeremy => [
                        Mood.neutral,
                        `I'm sorry to have gotten you into so much trouble. You should run as well, Khazard is too dangerous.`,
                    ],
                ],
            );
            return;
        case Stage.defeatedBouncer:
            await generalsAgreement(player, jeremy, [
                player => [Mood.quiz, `What does Khazard want with us now?`],
                jeremy => [Mood.neutral, `I don't know, but he won't be happy that you've killed his so called pet.`],
            ]);
            return;
        case Stage.sentToJail:
        case Stage.defeatedScorpion: {
            const talked = await dialogue(
                [player, jeremy],
                [
                    player => [Mood.angry, `Don't worry, I'll get us out of here.`],
                    jeremy => [Mood.neutral, `Thanks traveller. I'm sorry that you too are now a subject of this arena.`],
                ],
            );
            if (talked) {
                await nextFight(player);
            }
            return;
        }
        case Stage.defeatedOgre:
            await sentToTheCells(
                player,
                [
                    player => [Mood.neutral, `Come on Jeremy, we have to get out of here.`],
                    jeremy => [Mood.happy, `Thank you for saving my father.`],
                    ...wellDone,
                ],
                [jeremy],
            );
            return;
        case Stage.enteredOgreFight: {
            const talked = await dialogue(
                [player, jeremy],
                [
                    player => [Mood.quiz, `Jeremy, where's your father?`],
                    jeremy => [Mood.shock, `Quick, help him! That beast will kill him. He's too old to fight.`],
                ],
            );
            if (talked) {
                await ogreGoesForJustin(player);
            }
            return;
        }
        default:
    }
};
