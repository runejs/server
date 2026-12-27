import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';

/** Farmer Brumty, who stands in the enclosure on his own land: Lost City 377's farmer_brumty.rs2. */
export const BRUMTY = 'rs:farmer_brumty';

const beforehand: DialogueTree = [
    player => [Mood.neutral, `Hello there.`],
    brumty => [Mood.sad, `I have all the bad luck. My sheep all run off somewhere, and then those mourners tell me they're infected!`],
    player => [Mood.neutral, `Well, I hope things start to look up for you.`],
];
const hearsOfIt: DialogueTree = [
    player => [Mood.neutral, `Hello there. I've spoken to Councillor Halgrive. He has asked me to round up your sheep and slaughter them.`],
    brumty => [
        Mood.sad,
        `Well, I always knew someone would have to. Make sure you're careful about it; there should be a cattleprod in the barn you can use to herd up the sheep.`,
    ],
];
const warns: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    brumty => [
        Mood.neutral,
        `Hello adventurer. Be careful herding those sheep; I don't think they've wandered far, but if you touch them you risk getting infected by the plague. I suggest`,
    ],
    brumty => [
        Mood.neutral,
        `you use the cattle prod from the barn over there to herd them, that way you won't have to touch them directly and risk infection.`,
    ],
];
const afterwards: DialogueTree = [
    player => [Mood.neutral, `Hello there. I'm sorry about your sheep...`],
    brumty => [Mood.neutral, `That's ok, it had to be done for the sake of the town.`],
];

export const talkToBrumty = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    const tree =
        stage === Stage.notStarted ? beforehand : stage === Stage.needsSuit ? hearsOfIt : stage === Stage.herdsSheep ? warns : afterwards;
    await dialogue([player, { npc, key: 'brumty' }], tree);
};
