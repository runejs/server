import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { CABINET_KEY, STATUETTE, Stage, Trail, carries, setStage, stageOf, stateOf, update } from './stages';

/**
 * Varrock's museum, where the missing statuette stands in a locked case: the curator, who will not hear of it, his pocket, and the case.
 * Lost City 377's curator.rs2 and quest_golem.rs2; the ticks and the key left in hand are the recordings'.
 */
const THIEVING_LEVEL = 25;
/** human_pickpocket. */
const PICKS_POCKET = 881;
/** In the client's cycles, as recorded (3333 t932, 1788 t4215). */
const PICK_SOUND = { name: 'rs:sound/pick', delay: 10 };

/** Taken from its case and not in the temple yet, but neither carried nor in the bank. */
const isLost = (player: Player): boolean =>
    stateOf(player).statuetteTaken &&
    stageOf(player) === Stage.knowsOfStatuette &&
    !player.inventory.has(STATUETTE) &&
    !player.bank.has(STATUETTE);

const knowsWhatToAskFor = (player: Player): boolean => {
    const stage = stageOf(player);
    return (stage === Stage.repaired || stage === Stage.knowsOfStatuette) && stateOf(player).trail === Trail.readNotes;
};

const aStatuette = (player: Player, wasStolen: boolean): DialogueTree => [
    player => [Mood.neutral, `I'm looking for a statuette recovered from the city of Uzer.`],
    execute(() => setStage(player, Stage.knowsOfStatuette)),
    curator => [Mood.happy, `Ah yes, a very impressive artefact. The people of that city were excellent sculptors.`],
    curator => [Mood.neutral, `It's in the display case upstairs.`],
    // UNVERIFIED (CQ-103): Old School's transcript alone has it, for one who has lost the statuette; Lost City 377 leaves such a player
    // without a way on. A film would settle it.
    ...(wasStolen
        ? ([
              curator => [Mood.neutral, `That statuette was stolen recently, but now it's been returned.`],
              execute(() => update(player, { statuetteTaken: false })),
          ] satisfies DialogueTree)
        : []),
    player => [Mood.neutral, `No, I need to take it away with me.`],
    curator => [Mood.quiz, `What do you want it for?`],
    options => [
        `I want to open a portal to the lair of an elder-demon.`,
        [
            player => [Mood.neutral, `I want to open a portal to the lair of an elder-demon.`],
            curator => [Mood.shock, `Good heavens! I'd never let you do such a dangerous thing.`],
        ],
        `Well, I, er, just want it.`,
        [
            player => [Mood.confused, `Well, I, er, just want it.`],
            curator => [Mood.angry, `Well, you can't have it! This museum never lets go of its treasures.`],
        ],
    ],
];

/** What The Golem has a player ask the curator, before all else he can be asked. */
export const askOfStatuette = (player: Player): [text: string, tree: DialogueTree] | [] => {
    const wasStolen = isLost(player);
    if (!knowsWhatToAskFor(player) || (stateOf(player).statuetteTaken && !wasStolen)) {
        return [];
    }
    return [`I'm looking for a statuette recovered from the city of Uzer.`, aStatuette(player, wasStolen)];
};

export const pickCuratorsPocket: npcInteractionActionHandler = async ({ player }) => {
    if (player.skills.getLevel('thieving') < THIEVING_LEVEL) {
        await dialogue([player], [text => `You need a Thieving level of ${THIEVING_LEVEL} to do that.`]);
        return;
    }
    player.playAnimation(PICKS_POCKET);
    const isWanted = stageOf(player) >= Stage.knowsOfStatuette && !stateOf(player).statuetteTaken && !carries(player, CABINET_KEY);
    if (!isWanted) {
        player.sendMessage("You attempt to pick the curator's pocket, but he doesn't have anything of note.");
        return;
    }
    player.playSound(PICK_SOUND.name, 1, PICK_SOUND.delay);
    giveOrDrop(player, { itemId: gameId(CABINET_KEY), amount: 1 });
    // As on the film of 2007 (TvalMDEfVFE, 2:46); the recordings have "You pick the curator's pocket and steal a key."
    await dialogue([player], [item => [CABINET_KEY, `You steal a tiny key.`]]);
};

export const openCase: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('The cabinet is locked.');
};

export const keyOnCase: itemOnObjectActionHandler = async ({ player }) => {
    if (stateOf(player).statuetteTaken || stageOf(player) >= Stage.statuetteInserted) {
        player.sendMessage('You have already taken the statuette.');
        return;
    }
    update(player, { statuetteTaken: true });
    giveOrDrop(player, { itemId: gameId(STATUETTE), amount: 1 });
    try {
        // The box two ticks after the case is empty (3333 t953 to 955, 1788 t4236 to 4238)
        await player.delayManager.scriptDelay(1);
    } catch {
        return;
    }
    await dialogue([player], [item => [STATUETTE, `You open the cabinet and retrieve the statuette.`]]);
};
