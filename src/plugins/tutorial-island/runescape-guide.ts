import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, whenTabOpened } from './instructions';
import { Step, tutorialStep } from './progress';

/**
 * The RuneScape Guide, in his house on Tutorial Island, word for word from a video uploaded 10 Oct 2006
 * (research/TUTORIAL-2006.md): he welcomes the player and has them open the settings, and then sends them on. The faces
 * are Lost City 377's for his lines from before the rewrite, all neutral, as his face is on the stills.
 */
export const talkToRunescapeGuide: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'guide' }];
    const step = tutorialStep(player)!;
    const spanner = guide => [Mood.neutral, `You will notice a flashing icon of a spanner; please click on this to continue the tutorial.`];
    const sendOn = guide => [Mood.neutral, `To continue the tutorial go through that door over there and speak to your first instructor!`];
    if (step < Step.openSettings) {
        const finished = await dialogue(participants, [
            guide => [
                Mood.neutral,
                `Greetings! I see you are a new arrival to this land. My job is to welcome all new visitors. So welcome!`,
            ],
            guide => [Mood.neutral, `You have already learned the first thing needed to succeed in this world: talking to other people!`],
            guide => [
                Mood.neutral,
                `You will find many inhabitants of this world have useful things to say to you. By clicking on them with your mouse you can talk to them.`,
            ],
            guide => [
                Mood.neutral,
                `I would also suggest reading through some of the supporting information on the website. There you can find the Knowledge Base, which contains all the additional information you're ever likely to need. It also`,
            ],
            guide => [Mood.neutral, `contains maps and helpful tips to help you on your journey.`],
            spanner,
        ]);
        if (finished) {
            goToTutorialStep(player, Step.openSettings);
        }
    } else if (step === Step.openSettings) {
        await dialogue(participants, [spanner]);
    } else if (step === Step.settingsOpened) {
        const finished = await dialogue(participants, [guide => [Mood.neutral, `I'm glad you're making progress!`], sendOn]);
        if (finished) {
            goToTutorialStep(player, Step.interactWithScenery);
        }
    } else {
        // UNVERIFIED (MT-7): nobody on film speaks to him again. Lost City's words for it. A video would settle it.
        await dialogue(participants, [
            guide => [
                Mood.neutral,
                `Welcome back. You have already learnt the first thing needed to succeed in this world: talking to other people!`,
            ],
            guide => [
                Mood.neutral,
                `You will find many inhabitants of this world have useful things to say to you. By clicking on them, you can talk to them.`,
            ],
            guide => [Mood.neutral, `To continue the tutorial go through that door over there, and speak to your first instructor!`],
        ]);
    }
};

whenTabOpened(Step.openSettings, player => goToTutorialStep(player, Step.settingsOpened));
