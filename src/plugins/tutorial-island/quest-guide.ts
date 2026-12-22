import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, nearestNpc, whenTabOpened } from './instructions';
import { Step, tutorialStep } from './progress';
import type { Participants } from './recap';
import { wait } from './survival-tasks';

/**
 * The Quest Guide, who teaches the quest journal, and the ladder by his house down to the caves. His lines are word for
 * word from videos of February and April 2007 (research/TUTORIAL-2006.md); the faces and workings are Lost City 377's
 * quest_guide.rs2 and tut_doors_and_gates.rs2.
 */
// UNVERIFIED (MT-9): what he says out of turn is on no video. It is Lost City's, from before the tutorial was rewritten in
// October 2006. A video of it would settle it.
export const LADDER_DOWN = 3029;
export const LADDER_UP = 3028;

const CLIMB_UP = 828;
const CLIMB_DOWN = 827;
/** The caves lie this far north of the island on the map. */
const UNDERGROUND = 6400;

const JOURNAL: DialogueTree = [
    guide => [
        Mood.neutral,
        `When you start a quest it will change colour to yellow, and to green when you've finished. This is so you can easily see what's complete, what's started, and what's left to begin.`,
    ],
    guide => [
        Mood.neutral,
        `The start of quests are easy to find. Look out for the star icons on the minimap, just like the one you should see marking my house.`,
    ],
    guide => [
        Mood.neutral,
        `The quests themselves can vary greatly from collecting beads to hunting down dragons. Generally quests are started by talking to a non-player character like me, and will involve a series of tasks.`,
    ],
    guide => [
        Mood.neutral,
        `There's not a lot more I can tell you about questing. You have to experience the thrill of it yourself to fully understand. You may find some adventure in the caves under my house.`,
    ],
];

whenTabOpened(Step.openJournal, player => goToTutorialStep(player, Step.journalOpened));

export const talkToQuestGuide: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'guide' }];
    const step = tutorialStep(player)!;
    if (step < Step.findQuestGuide) {
        return;
    }
    if (step === Step.findQuestGuide) {
        const finished = await dialogue(participants, [
            guide => [
                Mood.neutral,
                `Ah. Welcome, adventurer. I'm here to tell you all about quests. Let's start by opening the quest side panel.`,
            ],
        ]);
        if (finished) {
            goToTutorialStep(player, Step.openJournal);
        }
    } else if (step === Step.openJournal) {
        await dialogue(participants, [guide => [Mood.quiz, `Have you not opened that menu yet?`]]);
    } else if (step === Step.journalOpened) {
        const finished = await dialogue(participants, [
            guide => [
                Mood.neutral,
                `Now you have the journal open I'll tell you a bit about it. At the moment all the quests are shown in red, which means you have not started them yet.`,
            ],
            ...JOURNAL,
        ]);
        if (finished) {
            goToTutorialStep(player, Step.enterCaves);
        }
    } else {
        await dialogue(participants, [
            guide => [Mood.quiz, `Would you like to hear more about quests again?`],
            options => [
                `Yes!`,
                [player => [Mood.neutral, `Yes!`], ...JOURNAL],
                `Nope, I'm ready to move on!`,
                [player => [Mood.neutral, `Nope, I'm ready to move on!`], guide => [Mood.neutral, `Okay then.`]],
            ],
        ]);
    }
};

const climb = async (player: Player, animation: number, north: number): Promise<void> => {
    player.playAnimation(animation);
    await wait(player, 0);
    player.teleport(new Position(player.position.x, player.position.y + north, player.position.level));
};

export const climbDown: objectInteractionActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step !== undefined && step < Step.enterCaves) {
        const npc = nearestNpc(player, 'rs:quest_guide');
        if (npc) {
            await dialogue([player, { npc, key: 'guide' }], [guide => [Mood.quiz, `I don't think you're ready to go down there yet.`]]);
        }
        return;
    }
    await climb(player, CLIMB_DOWN, UNDERGROUND);
    if (step === Step.enterCaves) {
        goToTutorialStep(player, Step.findMiningInstructor);
    }
};

export const climbUp: objectInteractionActionHandler = ({ player }) => climb(player, CLIMB_UP, -UNDERGROUND);
