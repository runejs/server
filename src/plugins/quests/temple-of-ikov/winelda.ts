import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { LIMPWURT_ROOT, Stage, goesFrom, stageOf } from './stages';

/** Winelda, who sends over the lava whoever has brought her roots: winelda.rs2. */
const ROOTS_WANTED = 20;
const ACROSS = new Position(2664, 9876, 0);

const AT_ONCE: CameraSpeed = { base: 100, scale: 232 };
const SLOWLY: CameraSpeed = { base: 3, scale: 10 };
const CASTING = 111;
const SMOKE = 86;
const [GOES, COMES] = [804, 803];
const TELEPORT = 'rs:sound/teleport_all';

/** Whoever leaves in the middle comes back where they were sent from, and asks again. */
const sendsAcross = async (player: Player, winelda: Npc): Promise<void> => {
    const { camera } = player;
    winelda.playGraphics({ id: CASTING, height: 92 });
    camera.moveTo({ x: 2659, y: 9880, height: 1500 }, AT_ONCE);
    camera.lookAt({ x: player.position.x, y: player.position.y, height: 50 }, AT_ONCE);
    try {
        if (!(await waitsThere(player, 0))) {
            return;
        }
        player.playAnimation(GOES);
        player.instance.playGraphic(player.position.copy(), SMOKE);
        player.playSound(TELEPORT);
        if (!(await waitsThere(player, 2))) {
            return;
        }
        camera.lookAt({ x: ACROSS.x, y: ACROSS.y, height: 50 }, SLOWLY);
        if (!(await waitsThere(player, 3))) {
            return;
        }
        player.playAnimation(COMES);
        player.teleport(ACROSS.copy());
        player.instance.playGraphic(ACROSS, SMOKE);
        await waitsThere(player, 2);
    } finally {
        camera.reset();
    }
};

const explains = (player: Player): DialogueTree => [
    winelda => [Mood.happy, `I'm knowing some magic trickesses!\nI could get over easy as that!`],
    winelda => [Mood.sad, `Don't tell them! They always come! They pester poor Winelda!`],
    player => [Mood.angry, `If you're such a great witch, get me over!`],
    winelda => [Mood.angry, `See! They pester Winelda!`],
    player => [Mood.neutral, `I can do something for you!`],
    winelda => [Mood.happy, `Good! Don't pester! Help!`],
    winelda => [Mood.neutral, `Get Winelda 20 limpwurt roots for my pot.`],
    winelda => [Mood.happy, `Then we shows them some magic!`],
    execute(() => goesFrom(player, Stage.beatWarrior, Stage.metWinelda)),
];

const seesPickle: DialogueTree = [
    winelda => [Mood.happy, `Hehe! We see you're in a pickle!`],
    winelda => [Mood.neutral, `Wants to be getting over the nasty lava do we?`],
    options => [
        `Nah, not bothered!`,
        [player => [Mood.neutral, `Nah, not bothered!`], winelda => [Mood.happy, `Hehe! Ye'll come back! They always come back!`]],
        `Yes we do!`,
        [player => [Mood.neutral, `Yes we do!`], winelda => [Mood.sad, `Mocking us are we? Clever one aren't we?`], leadTo(explains)],
        `Yes I do!`,
        [player => [Mood.neutral, `Yes I do!`], leadTo(explains)],
    ],
];

const ASKS: DialogueTree[number] = winelda => [Mood.neutral, `Have you got roots for poor Winelda?`];
const hasSome: DialogueTree = [
    ASKS,
    player => [Mood.happy, `I've got some limpwurt roots!`],
    winelda => [Mood.sad, `We needs 20 rooteses!`],
];
const hasNone: DialogueTree = [
    ASKS,
    player => [Mood.neutral, `How many did you need again?`],
    winelda => [Mood.neutral, `We needs 20 Limpwurt roots for pot.`],
];
const hasAll: DialogueTree = [
    player => [Mood.happy, `I've got you the limpwurt roots!`],
    winelda => [Mood.happy, `Good! Good! My potion is nearly ready! Bubble, bubble, toil and trouble!`],
    winelda => [Mood.happy, `Now we shows them ours magic! Hold on tight!`],
];
const onceMore: DialogueTree = [
    player => [Mood.neutral, `Hi again. Could you do the honours again please?`],
    winelda => [Mood.happy, `Certainly! We helps those that helps poor Winelda!`],
];

const takesRoots = (player: Player): boolean => {
    const slots = player.inventory.findAll(gameId(LIMPWURT_ROOT)).slice(0, ROOTS_WANTED);
    if (slots.length < ROOTS_WANTED) {
        return false;
    }
    for (let root = 0; root < ROOTS_WANTED; root++) {
        player.removeFirstItem(LIMPWURT_ROOT);
    }
    return true;
};

export const talkToWinelda = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'winelda' }], tree);
    const stage = stageOf(player);
    if (stage === Stage.beatWarrior) {
        await talks(seesPickle);
        return;
    }
    if (stage !== Stage.metWinelda) {
        if (await talks(onceMore)) {
            await sendsAcross(player, npc);
        }
        return;
    }
    const roots = player.inventory.amount(gameId(LIMPWURT_ROOT));
    if (roots < ROOTS_WANTED) {
        await talks(roots ? hasSome : hasNone);
    } else if ((await talks(hasAll)) && takesRoots(player)) {
        goesFrom(player, Stage.metWinelda, Stage.crossedLava);
        await sendsAcross(player, npc);
    }
};
