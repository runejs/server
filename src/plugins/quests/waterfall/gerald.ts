import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';

/** Gerald, who fishes below the falls: gerald.rs2. */
const THE_LAST_ONE = { id: 802, delay: 3 };

const notStarted = (npc: Npc): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    gerald => [
        Mood.happy,
        `Good day to your traveller,\nare you here to fish or just looking around?\nI've caught some beauties down here.`,
    ],
    player => [Mood.neutral, `Really?`],
    execute(() => npc.playAnimation(THE_LAST_ONE)),
    gerald => [Mood.neutral, `The last one was this big!`],
];

const started: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    gerald => [Mood.neutral, `Hello there.`],
    player => [Mood.quiz, `Have you seen a small boy?`],
    gerald => [Mood.neutral, `Nope, plenty of small fish though.`],
];

const later: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    gerald => [Mood.neutral, `Hello traveller.\nAre you here to fish or to hunt for treasure?`],
    player => [Mood.quiz, `Why do you say that?`],
    gerald => [Mood.neutral, `Adventurers pass through here every week,\nthey never find anything though.`],
];

export const talkToGerald: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const said = stage === Stage.notStarted ? notStarted(npc) : stage === Stage.started ? started : later;
    await dialogue([player, { npc, key: 'gerald' }], said);
};
