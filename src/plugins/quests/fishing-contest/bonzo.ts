import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import { CARP, CATCHES_IN_ALL, COINS, Stage, TROPHY, competes, setStage, stageOf, stateOf, update } from './stages';
import { smellsGarlic } from './stranger';

/** Bonzo, who runs the contest at his table: OSRS's transcript, with RuneScape's where that is silent. */
export const BONZO = 'rs:bonzo';
const FEE = 5;

const talks = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc: BONZO, key: 'bonzo' }], tree);

/** Up to his table, wherever they stand, and then this. */
const walksUp = (player: Player, then: () => Promise<void>): void => {
    const [bonzo] = activeWorld.findNpcsByKey(BONZO, player.instance.instanceId).filter(npc => npc.exists);
    if (bonzo) {
        player.interact({ target: { kind: 'actor', actor: bonzo }, arriveDelay: false, run: then });
    }
};

/** Out of the contest: the next one starts with nothing caught, and the stranger back in his place. */
const isOutOfIt = (player: Player, changes: { paid: boolean }): void => {
    update(player, { ...changes, caught: [], strangerGone: false });
    setStage(player, Stage.hasPass);
};

const PLACES: DialogueTree = [
    bonzo => [
        Mood.neutral,
        `Ok, nearly everyone is in their place already. You fish in the spot by the willow tree, and the Sinister Stranger, you fish by the pipes.`,
    ],
];
/** Paid, they are given their place; with garlic in the pipe they have the better one at once. */
export const takesPlace = async (player: Player): Promise<void> => {
    if (!(await talks(player, PLACES)) || stageOf(player) !== Stage.hasPass) {
        return;
    }
    setStage(player, Stage.fishesByWillow);
    if (stateOf(player).garlicInPipe) {
        await smellsGarlic(player);
    } else {
        await dialogue([player], [text => `Your fishing competition spot is beside the willow tree.`]);
    }
};

const pays = async (player: Player): Promise<void> => {
    if (coinsHeld(player) < FEE) {
        await talks(player, [player => [Mood.sad, `I don't have the 5gp though...`], bonzo => [Mood.angry, `No pay, no play.`]]);
        return;
    }
    payCoins(player, FEE);
    update(player, { paid: true });
    const heard = await talks(player, [
        item => [COINS, `You pay Bonzo 5 coins to enter the competition.`],
        bonzo => [Mood.happy, `Ok, we've got all the fishermen! It's time to roll!`],
    ]);
    if (heard) {
        await takesPlace(player);
    }
};

const invites = async (player: Player): Promise<void> => {
    let enters = false;
    const heard = await talks(player, [
        bonzo => [Mood.happy, `Roll up, roll up!`],
        bonzo => [Mood.happy, `Enter the great Hemenster fishing competition!`],
        bonzo => [Mood.happy, `Only 5gp entrance fee!`],
        options => [
            `I'll enter the competition please.`,
            [
                player => [Mood.neutral, `I'll enter the competition please.`],
                bonzo => [Mood.happy, `Marvelous!`],
                execute(() => (enters = true)),
            ],
            `No thanks, I'll just watch the fun.`,
            [player => [Mood.neutral, `No thanks, I'll just watch the fun.`]],
        ],
    ]);
    if (heard && enters) {
        await pays(player);
    }
};

const LOSES_TO = [`And the winner is... The stranger in black!`, `And the winner is... local favourite - Big Dave!`];
const judges = async (player: Player): Promise<void> => {
    if (!(await dialogue([player], [text => `You hand over your catch.`])) || !competes(player)) {
        return;
    }
    const hasWon = player.inventory.has(CARP);
    // The carp are all his; of other fish what was caught here, and nothing they came with
    takeItems(player, gameId(CARP), Number.POSITIVE_INFINITY);
    for (const fish of stateOf(player).caught.filter(each => each !== CARP)) {
        takeItems(player, gameId(fish), 1);
    }
    if (!hasWon) {
        isOutOfIt(player, { paid: false });
        await talks(player, [bonzo => [Mood.happy, LOSES_TO[randomBetween(0, LOSES_TO.length - 1)]]]);
        return;
    }
    update(player, { paid: false, caught: [] });
    setStage(player, Stage.hasWon);
    giveOrDrop(player, { itemId: gameId(TROPHY), amount: 1 });
    await talks(player, [
        bonzo => [
            Mood.happy,
            `We have a new winner! The heroic-looking person who was fishing by the pipes has caught the biggest carp I've seen since Grandpa Jack used to compete!`,
        ],
        item => [TROPHY, `You are given the Hemenster fishing trophy!`],
    ]);
};

/** A whistle at the end: RuneScape's transcript. UNVERIFIED (MF-195): which; the cache has this one by its name and another, 1569. */
const WHISTLE = 'rs:sound/end_whistle';
/** All is caught that may be: up to the table they go. */
export const timeIsUp = async (player: Player): Promise<void> => {
    player.playSound(WHISTLE);
    if (await talks(player, [bonzo => [Mood.happy, `Okay folks, time's up! Let's see who caught the biggest fish!`]])) {
        walksUp(player, () => judges(player));
    }
};

const mayFindBigger: DialogueTree = [
    player => [Mood.confused, `I think I might still be able to find a bigger fish.`],
    bonzo => [Mood.happy, `Ok, good luck!`],
];
const asksHowItGoes = async (player: Player): Promise<void> => {
    const { caught } = stateOf(player);
    if (caught.length >= CATCHES_IN_ALL) {
        await timeIsUp(player);
        return;
    }
    let isJudged = false;
    const isDoneHere = execute(() => (isJudged = true));
    const answer: DialogueTree =
        caught.length === 0
            ? mayFindBigger
            : player.inventory.has(CARP)
              ? [
                    options => [
                        `I have this big fish. Is it enough to win?`,
                        [
                            player => [Mood.quiz, `I have this big fish.`],
                            player => [Mood.quiz, `Is it enough to win?`],
                            bonzo => [Mood.neutral, `Well, we'll just wait till time is up.`],
                            text => `You wait`,
                            isDoneHere,
                        ],
                        `I think I might still be able to find a bigger fish.`,
                        mayFindBigger,
                    ],
                ]
              : [player => [Mood.happy, `I caught some fish! Here...`], isDoneHere];
    const heard = await talks(player, [bonzo => [Mood.happy, `So how are you doing so far?`], leadTo(() => answer)]);
    if (heard && isJudged) {
        await judges(player);
    }
};

const lostTrophy = (player: Player): DialogueTree => [
    bonzo => [Mood.happy, `Hello champ!`],
    player => [Mood.sad, `I don't feel like a champ...`],
    bonzo => [Mood.quiz, `Why not champ?`],
    player => [Mood.sad, `I lost my fishing trophy...`],
    bonzo => [Mood.happy, `Is that all chump? Don't worry, I have a spare!`],
    execute(() => giveOrDrop(player, { itemId: gameId(TROPHY), amount: 1 })),
];
const isChamp: DialogueTree = [
    bonzo => [Mood.happy, `Hello champ!`],
    bonzo => [Mood.happy, `So any hints on how to fish?`],
    player => [Mood.neutral, `I think I'll keep them to myself.`],
];

export const talkToBonzo = async ({ player }: Pick<NpcInteractionAction, 'player'>): Promise<void> => {
    const stage = stageOf(player);
    if (competes(player)) {
        await asksHowItGoes(player);
    } else if (stage === Stage.hasPass && stateOf(player).paid) {
        await takesPlace(player);
    } else if (stage <= Stage.hasPass) {
        await invites(player);
    } else {
        await talks(player, stage === Stage.hasWon && !player.inventory.has(TROPHY) ? lostTrophy(player) : isChamp);
    }
};

export const paysBonzo = async ({ player }: NpcInteractionAction): Promise<void> => {
    if (competes(player) || stateOf(player).paid) {
        await talks(player, [bonzo => [Mood.happy, `You've already paid, you don't need to pay me again!`]]);
    } else if (stageOf(player) > Stage.hasPass) {
        await talkToBonzo({ player });
    } else {
        await pays(player);
    }
};

/** Somebody casts a line who has not paid. */
export const callsToPay = async (player: Player): Promise<void> => {
    const heard = await talks(player, [
        bonzo => [Mood.happy, `Hey, you need to pay to enter the competition first! Only 5 gp entrance fee!`],
    ]);
    if (heard) {
        walksUp(player, () => invites(player));
    }
};

/** Out by the gate in the middle of it: whether they go. */
export const callsItQuits = async (player: Player): Promise<boolean> => {
    let quits = false;
    const heard = await talks(player, [
        bonzo => [Mood.neutral, `So you're calling it quits here for now?`],
        options => [
            `Yes I'll compete again another day.`,
            [
                player => [Mood.neutral, `Yes I'll compete again another day.`],
                bonzo => [Mood.happy, `Ok, I'll see you again.`],
                execute(() => (quits = true)),
            ],
            `Actually I'll go back and catch some more.`,
            [player => [Mood.neutral, `Actually I'll go back and catch some more.`], bonzo => [Mood.happy, `Good luck!`]],
        ],
    ]);
    if (!heard || !quits) {
        return false;
    }
    // Paid is paid: in Old School it is not asked for again (Lost City 377 has it from somebody who tried); its own asks again, after Classic
    isOutOfIt(player, { paid: true });
    return true;
};
