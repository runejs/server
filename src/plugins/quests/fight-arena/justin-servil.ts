import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { generalsAgreement, letOutBouncer, letOutScorpion, sentToTheCells, wellDone } from './arena';
import { Stage, stageOf } from './stages';

/**
 * Justin Servil in the arena: 377's justin_servil.rs2, in the transcript's words. After the ogre his thanks end in a
 * full stop where the ogre's fall has a comma: the transcript's two. The transcript's second "Don't worry, I'll get
 * us out of here." after his Bouncer warning is left out: it is the scorpion fight's line, copied in.
 *
 * His faces are as on film: glad, sad at Bouncer's name, plain afterwards (nptASzjG_Xk at 4:14, Oltfw1gvWjQ at 9:59,
 * Y6eWjQnV4Mo at 6:43, DMYjQrzmBT8 at 7:37). UNVERIFIED (FAR-4): those after Bouncer's death, Lost City's guesses.
 */
export const talkToJustin: npcInteractionActionHandler = async ({ player, npc }) => {
    const justin = { npc, key: 'justin' };
    switch (stageOf(player)) {
        case Stage.enteredOgreFight:
            await dialogue(
                [player, justin],
                [
                    player => [Mood.angry, `Lady Servil sent me to rescue you and your son. Come on, we have to get out of here.`],
                    justin => [Mood.sad, `I'm too old to fight. I'm afraid you'll have to kill that ogre by yourself.`],
                ],
            );
            return;
        case Stage.defeatedOgre:
            await sentToTheCells(
                player,
                [
                    player => [Mood.quiz, `Are you alright?`],
                    justin => [Mood.happy, `You saved my life and my son's. I am eternally in your debt brave traveller.`],
                    ...wellDone,
                ],
                [justin],
            );
            return;
        case Stage.sentToJail:
            if (
                await dialogue(
                    [player, justin],
                    [
                        player => [Mood.angry, `Don't worry, I'll get us out of here.`],
                        justin => [Mood.sad, `You've incurred the anger of Khazard yourself now. He won't let any of us go easily.`],
                    ],
                )
            ) {
                await letOutScorpion(player);
            }
            return;
        case Stage.defeatedScorpion:
            if (
                await dialogue(
                    [player, justin],
                    [
                        player => [Mood.angry, `Come on, we only have to fight a creature called bouncer now.`],
                        justin => [Mood.sad, `You may laugh, but the name of the General's 'pet' is feared by many in this land.`],
                    ],
                )
            ) {
                await letOutBouncer(player);
            }
            return;
        case Stage.defeatedBouncer:
            await generalsAgreement(player, justin, [
                player => [Mood.quiz, `What does Khazard want with us now?`],
                justin => [Mood.sad, `I don't know, but I can't imagine he'll be happy with you now.`],
            ]);
            return;
        case Stage.freedServils:
            await dialogue(
                [player, justin],
                [
                    player => [Mood.neutral, `You can run, Khazard's interest is in me now.`],
                    justin => [
                        Mood.neutral,
                        `My thanks, we'll be ok now. I suggest you run too, General Khazard is mighty and his anger fearsome.`,
                    ],
                ],
            );
            return;
        case Stage.defeatedGeneral:
            await dialogue(
                [player, justin],
                [
                    player => [Mood.neutral, `Khazard is dead, you can return to your wife.`],
                    justin => [
                        Mood.neutral,
                        `My thanks. But Khazard is not as easy to kill as you might think. I suggest that none of us remain here too long.`,
                    ],
                ],
            );
            return;
        default:
    }
};
