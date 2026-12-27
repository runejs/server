import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import {
    CLAY_PIECES,
    PROGRAM,
    QUEST_ID,
    Stage,
    carries,
    isDone,
    isHeadOpen,
    nothingInteresting,
    setHeadOpen,
    setStage,
    stageOf,
    stateOf,
    update,
} from './stages';

/**
 * The clay golem in the ruins of Uzer: his talk, his repair, and the words put into his skull. He looks as whole as he is by varbit 348,
 * and speaks with the head he then has. golem_golem.rs2; the faces, the clay's sound and "What enemy?" are the recordings'.
 */
const CRAFTING_LEVEL = 20;
/** human_pickpocket. */
const APPLIES_CLAY = 881;
/** In the client's cycles after the piece is on. */
const CLAY_SOUND = { name: 'rs:sound/golem_repairclay', delay: 5 };
const PROGRAM_SOUND = 'rs:sound/golem_program';
export const SOFT_CLAY = 'rs:soft_clay';

const MY_TASK: DialogueTree = [golem => [Mood.sad, `My task is incomplete. You must open the portal so I can defeat the great demon.`]];

const notStarted = (player: Player): DialogueTree => [
    golem => [Mood.sad, `Damage... severe...\ntask... incomplete...`],
    options => [
        `Shall I try to repair you?`,
        [
            execute(() => setStage(player, Stage.started)),
            player => [Mood.quiz, `Shall I try to repair you?`],
            golem => [Mood.happy, `Repairs... needed...`],
        ],
        `I'm not going to find a conversation here!`,
        [
            player => [Mood.bored, `I'm not going to find a conversation here!`],
            golem => [Mood.angry, `Graar!`],
            golem => [Mood.angry, `Must... not... injure... human...`],
        ],
    ],
];

const openThePortal: DialogueTree = [
    ...MY_TASK,
    options => [
        `How do I open the portal?`,
        [
            player => [Mood.quiz, `How do I open the portal?`],
            golem => [Mood.neutral, `The four statuettes in the temple must be turned to the correct pattern.`],
            golem => [Mood.neutral, `I do not know the pattern. Golems are not permitted to open the portal.`],
        ],
        `What makes you think you can defeat the demon?`,
        [
            player => [Mood.quiz, `What makes you think you can defeat the demon?`],
            // UNVERIFIED (CQ-103): the two spaces, as in Lost City 377 and Old School's transcript; no picture of the box
            golem => [
                Mood.neutral,
                `If not I, then who else?  No living being can destroy the demon. That is why the golems were created in the first place.`,
            ],
            golem => [
                Mood.neutral,
                `But the demon was badly wounded and elder-demons heal very slowly indeed. It was almost dead when it retreated to its own dimension.`,
            ],
            golem => [Mood.neutral, `Now that I am repaired, I will be able to destroy it easily!`],
        ],
        `I'll get right on it.`,
        [player => [Mood.happy, `I'll get right on it.`]],
    ],
];

const portalIsOpen: DialogueTree = [
    ...MY_TASK,
    player => [Mood.neutral, `I opened the portal.`],
    golem => [Mood.neutral, `Golems cannot pass through the portal. But the demon will soon emerge. I must ready myself for combat!`],
];

const demonIsDead = (player: Player): DialogueTree => [
    ...MY_TASK,
    player => [Mood.happy, `It's okay, the demon is dead!`],
    golem => [Mood.confused, `The demon must be defeated...`],
    player => [Mood.quiz, `No, you don't understand. I saw the demon's skeleton. It must have died of its wounds.`],
    golem => [Mood.confused, `Demon must be defeated! Task incomplete.`],
    execute(() => setStage(player, Stage.toldGolem)),
];

const alreadyTold: DialogueTree = [
    ...MY_TASK,
    player => [Mood.angry, `I already told you, he's dead!`],
    golem => [Mood.sad, `Task incomplete.`],
    player => [Mood.neutral, `Oh, how am I going to convince you?`],
];

const atRest: DialogueTree = [
    golem => [Mood.happy, `Thank you for helping me. A golem can have no greater satisfaction than knowing that its task is complete.`],
    player => [Mood.quiz, `But the whole city is destroyed! Doesn't that bother you?`],
    golem => [
        Mood.happy,
        `I was never programmed to appreciate the city. My only purpose was the destruction of the demon, and that is achieved!`,
    ],
];

const talkFor = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.notStarted:
            return notStarted(player);
        case Stage.started:
            return [golem => [Mood.sad, `Damage... severe...`]];
        case Stage.repaired:
        case Stage.knowsOfStatuette:
        case Stage.statuetteInserted:
            return openThePortal;
        case Stage.doorOpen:
            return portalIsOpen;
        case Stage.enteredPortal:
            return demonIsDead(player);
        case Stage.toldGolem:
            return alreadyTold;
        default:
            return atRest;
    }
};

export const talkToGolem: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'golem' }], talkFor(player));
};

const PIECES = [
    `You apply some clay to the golem's wounds. The clay begins to harden in the hot sun.`,
    `You fix the golem's legs.`,
    `The golem is nearly whole.`,
    `You repair the golem with a final piece of clay.`,
];

const repaired: DialogueTree = [
    golem => [Mood.confused, `Damage repaired...`],
    golem => [Mood.happy, `Thank you. My body and mind are fully healed.`],
    golem => [Mood.neutral, `Now I must complete my task by defeating the great enemy.`],
    player => [Mood.quiz, `What enemy?`],
    golem => [Mood.neutral, `A great demon. It broke through from its dimension to attack the city.`],
    golem => [Mood.neutral, `The golem army was created to fight it. Many were destroyed, but we drove the demon back!`],
    golem => [
        Mood.neutral,
        `The demon is still wounded. You must open the portal so that I can strike the final blow and complete my task.`,
    ],
];

const isSkilledEnough = (player: Player): boolean => {
    if (player.skills.getLevel('crafting') >= CRAFTING_LEVEL) {
        return true;
    }
    player.sendMessage(`You need level ${CRAFTING_LEVEL} crafting to repair the golem.`);
    return false;
};

/** A piece a click; the last one is the repair, whether he is heard out or not. */
export const softClayOnGolem: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (!isSkilledEnough(player)) {
        return;
    }
    if (stageOf(player) === Stage.notStarted) {
        player.sendMessage('Maybe you should ask the golem first!');
        return;
    }
    const { clay } = stateOf(player);
    if (clay >= CLAY_PIECES) {
        player.sendMessage('You have already repaired the golem.');
        return;
    }
    if (player.removeFirstItem(SOFT_CLAY) === -1) {
        return;
    }
    update(player, { clay: clay + 1 });
    player.playAnimation(APPLIES_CLAY);
    player.playSound(CLAY_SOUND.name, 1, CLAY_SOUND.delay);
    const isLast = clay + 1 === CLAY_PIECES;
    if (isLast) {
        setStage(player, Stage.repaired);
    }
    await dialogue([player, { npc, key: 'golem' }], [item => [SOFT_CLAY, PIECES[clay]], ...(isLast ? repaired : [])]);
};

export const hardClayOnGolem: itemOnNpcActionHandler = ({ player }) => {
    if (isSkilledEnough(player)) {
        player.sendMessage('The clay is not soft enough to stick to the golem.');
    }
};

/** The eleventh tick after it opened, but no sooner than the second after his last words: 3333 t1251 to 1262, 1788 t4392 to 4404. */
const HEAD_STAYS_OPEN = 11;
const AFTER_HIS_WORDS = 2;

const headShuts = (player: Player): void => {
    if (!isHeadOpen(player) || !activeWorld.playerOnline(player)) {
        return;
    }
    // It takes the quest's scroll away with it, in both recordings, with nobody clicking (3333 t1262, 1788 t4404).
    // UNVERIFIED (CQ-103): that it did in 2006. A film of the end would settle it.
    player.interfaceState.closeAllSlots();
    setHeadOpen(player, false);
    player.sendMessage("The golem's skull shuts automatically.");
};

/** Whether the implement is used on him for something else than his own quest's program, and that is done. */
type SkullUse = (...action: Parameters<itemOnNpcActionHandler>) => boolean;
const otherUses: SkullUse[] = [];
/** For a quest that has him opened for another reason: asked first, as somebody uses the implement on him. */
export const addSkullUse = (use: SkullUse): void => void otherUses.push(use);

export const implementOnGolem: itemOnNpcActionHandler = async action => {
    const { player } = action;
    if (otherUses.some(use => use(action))) {
        return;
    }
    if (isHeadOpen(player)) {
        player.sendMessage("The golem's head is already open.");
        return;
    }
    setHeadOpen(player, true);
    player.sendMessage("You insert the key and the golem's skull hinges open.");
    for (let open = 0, silent = 0; activeWorld.playerOnline(player) && (open < HEAD_STAYS_OPEN || silent < AFTER_HIS_WORDS); open++) {
        await schedule(1);
        silent = player.interfaceState.widgetOpen('chatbox') ? 0 : silent + 1;
    }
    headShuts(player);
};

export const programOnGolem: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (!isHeadOpen(player)) {
        player.sendMessage("You can't see a way to put the instructions in the golem's skull.");
        return;
    }
    if (isDone(player)) {
        nothingInteresting(player);
        return;
    }
    await runProgram(player, npc);
};

const runProgram = async (player: Player, npc: Npc): Promise<void> => {
    player.playSound(PROGRAM_SOUND);
    const isHeardOut = await dialogue(
        [player, { npc, key: 'golem' }],
        [
            golem => [Mood.confused, `New instructions...\nUpdating program...`],
            golem => [Mood.happy, `Task complete!`],
            golem => [Mood.happy, `Thank you. Now my mind is at rest.`],
        ],
    );
    if (isHeardOut && stageOf(player) === Stage.toldGolem && carries(player, PROGRAM)) {
        // Used up in the very tick (3333 t1260, 1788 t4402); Lost City leaves it
        player.removeFirstItem(PROGRAM);
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
