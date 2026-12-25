import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, Trail, setStage, stageOf, stateOf, update } from './stages';

/** Elissa at the Digsite, whose letter lies in the ruins: golem_elissa.rs2, with the recordings' faces. */

type Choice = [text: string, tree: DialogueTree];

const whatDoYouDo: Choice = [
    `What do you do here?`,
    [
        player => [Mood.neutral, `What do you do here?`],
        elissa => [Mood.neutral, `I'm helping with the dig. I'm an expert on Third Age architecture.`],
    ],
];

const whatIsThisPlace: Choice = [
    `What is this place?`,
    [
        player => [Mood.neutral, `What is this place?`],
        elissa => [Mood.shifty, `In the Third Age, this was a great city. Look at these giant walls! They put Varrock to shame!`],
        options => [
            `I don't know, Varrock is pretty impressive.`,
            [
                player => [Mood.neutral, `I don't know, Varrock palace is impressive.`],
                elissa => [
                    Mood.angry,
                    `Hmph. I don't think it will look this good when it's been buried in the ground for three thousand years!`,
                ],
            ],
            `What happened to the city?`,
            [
                player => [Mood.quiz, `What happened to the city?`],
                elissa => [Mood.shifty, `No one knows for sure.`],
                elissa => [Mood.neutral, `But the Third Age was a time of destruction, when the gods were violently at war.`],
                elissa => [Mood.sad, `Many great civilizations were destroyed then.`],
            ],
        ],
    ],
];

const aLetter = (player: Player): Choice => [
    `I found a letter in the desert with your name on.`,
    [
        player => [Mood.quiz, `I found a letter in the desert with your name on.`],
        elissa => [Mood.neutral, `Ah, so you've found the ruins of Uzer.`],
        elissa => [Mood.sad, `I wrote that letter to my late husband when he was exploring there.`],
        elissa => [
            Mood.sad,
            `That was a great city as well, but the museum could only fund one excavation and this one was closer to home.`,
        ],
        elissa => [Mood.neutral, `If you're interested in his expedition, the notes he made are in the library in the Exam Centre.`],
        execute(() => update(player, { trail: Trail.askedElissa })),
    ],
];

const whereAreTheNotes: Choice = [
    `Where did you say the notes were?`,
    [player => [Mood.quiz, `Where did you say the notes were?`], elissa => [Mood.neutral, `They're on a bookcase in the Exam Centre.`]],
];

const whereIsTheStatuette = (player: Player): Choice => [
    `Where is the statuette that Varmen took back from Uzer?`,
    [
        player => [Mood.quiz, `Where is the statuette that Varmen took back from Uzer?`],
        // UNVERIFIED (CQ-103): two spaces, as in Old School's transcript; Lost City 377 has one, and no film shows the box
        elissa => [Mood.neutral, `The statuette?  Oh, yes...`],
        elissa => [Mood.sad, `That statuette was the only thing we had to show from that expedition.`],
        elissa => [
            Mood.neutral,
            `It was very worn, but you can still make out a lot of detail. The Uzerians were expert sculptors. It's a pity we only have that small example.`,
        ],
        elissa => [Mood.neutral, `Now it's on display in the Varrock museum.`],
        execute(() => setStage(player, Stage.knowsOfStatuette)),
    ],
];

const needToGo: Choice = [`Sorry, I need to go.`, [player => [Mood.neutral, `Sorry, I need to go.`]]];

/** The one thing more to ask, by how far the letter has led. */
const onTheTrail = (player: Player): Choice[] => {
    const { trail } = stateOf(player);
    if (trail === Trail.readLetter) {
        return [aLetter(player)];
    }
    if (trail === Trail.askedElissa) {
        return [whereAreTheNotes];
    }
    return trail === Trail.readNotes && stageOf(player) === Stage.repaired ? [whereIsTheStatuette(player)] : [];
};

export const talkToElissa: npcInteractionActionHandler = async ({ player, npc }) => {
    const choices = [whatDoYouDo, whatIsThisPlace, ...onTheTrail(player), needToGo];
    await dialogue([player, { npc, key: 'elissa' }], [elissa => [Mood.happy, `Hello there.`], options => choices.flat()]);
};
