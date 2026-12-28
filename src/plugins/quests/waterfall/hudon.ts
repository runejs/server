import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, isDone, reach, stageOf } from './stages';

/** Hudon on his island, who shares his treasure with nobody: hudon.rs2. Over the water he hears nothing. */
const doneTalking = (player: Player) => execute(() => reach(player, Stage.spokenToHudon));

const started = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello son, are you okay?`],
    hudon => [Mood.neutral, `Don't play nice with me,\nI know you're looking for the treasure too.`],
    player => [Mood.neutral, `Your mum sent me to find you.`],
    hudon => [Mood.neutral, `I'll go home when I've found the treasure.\nI'm going to be a rich man.`],
    player => [Mood.neutral, `Where is this treasure you talk of?`],
    hudon => [Mood.neutral, `Just because I'm small doesn't mean I'm dumb! If I told you, you would take it all for yourself.`],
    player => [Mood.neutral, `Maybe I could help.`],
    doneTalking(player),
    hudon => [Mood.neutral, `I'm fine alone.`],
    player => [Mood.neutral, `Ok, I'll leave you to it.`],
];

/** As the raft has struck. "The treasure too" is the film's, 18 March 2007, 0:57; Lost City has it without. */
const washedAshore = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello son, are you okay? You need help?`],
    hudon => [Mood.neutral, `It looks like you need the help.`],
    player => [Mood.neutral, `Your mum sent me to find you.`],
    hudon => [Mood.neutral, `Don't play nice with me,\nI know you're looking for the treasure too.`],
    player => [Mood.neutral, `Where is this treasure you talk of?`],
    hudon => [Mood.neutral, `Just because I'm small doesn't mean I'm dumb! If I told you, you would take it all for yourself.`],
    player => [Mood.neutral, `Maybe I could help.`],
    doneTalking(player),
    hudon => [Mood.neutral, `I'm fine alone.`],
    execute(() => player.sendMessage('Hudon is refusing to leave the waterfall')),
];

const BY_STAGE: Record<number, DialogueTree> = {
    [Stage.notStarted]: [
        player => [Mood.neutral, `Hello there.`],
        hudon => [Mood.neutral, `What do you want?`],
        player => [Mood.neutral, `Nothing, just passing by.`],
    ],
    [Stage.spokenToHudon]: [
        player => [Mood.neutral, `So you're still here.`],
        hudon => [Mood.neutral, `I'll find that treasure soon,\njust you wait and see.`],
    ],
    [Stage.readBook]: [
        player => [Mood.neutral, `Hello Hudon.`],
        hudon => [Mood.neutral, `Oh it's you,\ntrying to find my treasure again are you?`],
        player => [Mood.neutral, `I didn't know it belonged to you.`],
        hudon => [
            Mood.neutral,
            `It will do when I find it.\nI just need to get into this blasted waterfall\nI've been washed downstream three times already.`,
        ],
    ],
    [Stage.enteredTomb]: [
        player => [Mood.neutral, `Hello again.`],
        hudon => [Mood.neutral, `Not you still, why don't you give up?`],
        player => [Mood.neutral, `And miss all the fun!`],
        hudon => [Mood.neutral, `You do understand that anything you find you have to share with me.`],
        player => [Mood.neutral, `Why's that?`],
        hudon => [Mood.neutral, `Because I told you about the treasure.`],
        player => [Mood.neutral, `Well, I wouldn't count on it.`],
        hudon => [Mood.neutral, `That's not fair.`],
        player => [Mood.neutral, `Neither is life kid.`],
    ],
};

const inTheFalls: DialogueTree = [
    player => [Mood.neutral, `How are you doing, Hudon?`],
    hudon => [Mood.neutral, `No luck yet I'm afraid.`],
    player => [Mood.neutral, `Me neither. but I don't give up easily.`],
];

const lostHisTreasure: DialogueTree = [
    player => [Mood.neutral, `Hello again.`],
    hudon => [Mood.neutral, `You stole my treasure. I saw you!`],
    player => [Mood.neutral, `I'll make sure it goes to a good cause.`],
    hudon => [Mood.neutral, `Hmmmm!`],
];

const talkOf = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.started) {
        return started(player);
    }
    return BY_STAGE[stage] ?? (isDone(player) ? lostHisTreasure : inTheFalls);
};

/** The island he is on, corner to corner (Lost City 289's zone). */
const ISLAND = [new Position(2510, 3476), new Position(2514, 3481)] as const;

export const talkToHudon: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!player.position.within(...ISLAND)) {
        // UNVERIFIED (CQ-121): Lost City 289's and both games'; Lost City 377 lets them talk over the water. The lines break as in 289.
        await dialogue(
            [player],
            [
                text =>
                    `Hudon can't hear you because of the noise of the waterfall.\nPerhaps the acoustics would be better from that island?`,
            ],
        );
        return;
    }
    await dialogue([player, { npc, key: 'hudon' }], talkOf(player));
};

/** He speaks first to whoever has just been thrown onto his bank. */
export const hudonSpeaksFirst = async (player: Player, npc: Npc): Promise<void> => {
    await dialogue([player, { npc, key: 'hudon' }], washedAshore(player));
};
