import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep } from './instructions';
import { Step, tutorialStep } from './progress';

/**
 * The RuneScape Guide, in his house on Tutorial Island. His talk is Lost City 377's runescape_guide.rs2, moods and all;
 * his first line is on RuneVillage's screenshot of 2005 but for "all the new visitors" (the picture has "all new
 * visitors", and so does this). The step Lost City dates to October 2006 and leaves out, the flashing spanner, is not
 * here either: no source says where in his talk it comes (research NS-68).
 */
export const talkToRunescapeGuide: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'guide' }];
    if (tutorialStep(player) !== Step.designedCharacter) {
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
        return;
    }
    const finished = await dialogue(participants, [
        guide => [Mood.neutral, `Greetings! I see you are a new arrival to this land. My job is to welcome all new visitors. So welcome!`],
        guide => [Mood.neutral, `You have already learnt the first thing needed to succeed in this world... Talking to other people!`],
        guide => [
            Mood.neutral,
            `You will find many inhabitants of this world have useful things to say to you. By clicking on them with your mouse you can talk to them.`,
        ],
        guide => [
            Mood.neutral,
            `I would also suggest reading through some of the supporting information on the website. There you can find maps, a bestiary, and much more.`,
        ],
        guide => [Mood.neutral, `To continue the tutorial go through that door over there, and speak to your first instructor!`],
    ]);
    if (finished) {
        goToTutorialStep(player, Step.interactWithScenery);
    }
};
