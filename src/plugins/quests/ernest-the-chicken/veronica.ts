import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, Stage, stageOf } from './stages';

/**
 * Veronica, by the manor's gate: 2009scape's VeronicaDialogue (its typos "foudn", "resucing" and "direction" mended
 * from the OSRS transcript) with 2004scape's veronica.rs2 moods. The quest starts where 2004scape starts it, once she
 * has asked. 2004scape's "Veronica lets out an ear piercing shriek." is in neither later source.
 */
const start = (player: Player): DialogueTree => [
    veronica => [Mood.shock, `Can you please help me? I'm in a terrible spot of trouble.`],
    options => [
        `Aha, sounds like a quest. I'll help.`,
        [
            player => [Mood.happy, `Aha, sounds like a quest. I'll help.`],
            veronica => [Mood.neutral, `Yes yes, I suppose it is a quest. My fiance Ernest and I came upon this house.`],
            veronica => [Mood.neutral, `Seeing as we were a little lost Ernest decided to go in and ask for directions.`],
            veronica => [Mood.neutral, `That was an hour ago. That house looks spooky, can you go and see if you can find him for me?`],
            execute(() => player.setQuestProgress(QUEST_ID, Stage.started)),
            player => [Mood.neutral, `Ok, I'll see what I can do.`],
            veronica => [Mood.happy, `Thank you, thank you. I'm very grateful.`],
        ],
        `No, I'm looking for something to kill.`,
        [player => [Mood.neutral, `No, I'm looking for something to kill.`], veronica => [Mood.shock, `Oooh, you violent person you.`]],
    ],
];

const stillLooking: DialogueTree = [veronica => [Mood.quiz, `Have you found my sweetheart yet?`], player => [Mood.sad, `No, not yet.`]];

const heIsAChicken: DialogueTree = [
    veronica => [Mood.quiz, `Have you found my sweetheart yet?`],
    player => [Mood.happy, `Yes, he's a chicken.`],
    veronica => [Mood.confused, `I know he's not exactly brave but I think you're being a bit harsh.`],
    player => [Mood.neutral, `No no, he's been turned into an actual chicken by a mad scientist.`],
    veronica => [Mood.shock, `Eeeeeek!`],
    veronica => [Mood.shock, `My poor darling, why must these things happen to us.`],
    player => [Mood.neutral, `Well I'm doing my best to turn him back.`],
    veronica => [Mood.neutral, `Well be quick, I'm sure being a chicken can't be good for him.`],
];

const rescued: DialogueTree = [
    veronica => [Mood.happy, `Thank you for rescuing Ernest.`],
    player => [Mood.quiz, `Where is he now?`],
    veronica => [Mood.neutral, `Oh he went off to talk to some green warty guy. I'm sure he'll be back soon.`],
];

export const talkToVeronica: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const tree =
        stage === 'complete' ? rescued : stage === Stage.notStarted ? start(player) : stage === Stage.started ? stillLooking : heIsAChicken;
    await dialogue([player, { npc, key: 'veronica' }], tree);
};
