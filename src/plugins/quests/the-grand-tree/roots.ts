import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { showStage } from '@plugins/objects/staged-object';
import { onObstacle, pDelay, walkOver } from '@plugins/skills/agility/obstacles';
import { QUEST_ID, ROCK, Stage, THICK, isDone, owns, stageOf } from './stages';

/** Under the Grand Tree: the way down, the roots that may hold the last rock, and those before the mine. quest_grandtree.rs2. UNVERIFIED (CQ-119). */
export const TRAPDOOR = { id: 2446, at: new Position(2463, 3497, 0) } as const;
export const TRAPDOOR_OPEN = 2445;
export const ROOTS = [1985, 1986];
export const MINE_ROOTS = 2451;

const STOOPS = 827;
const DOOR_OPENS = 'rs:sound/door_open';
const UNDERGROUND = 6400;

export const opensTrapdoor = ({ player, object }: ObjectInteractionAction): Promise<void> | void => {
    if (!isDone(player)) {
        player.sendMessage("The trapdoor won't open!");
        return;
    }
    return onObstacle(player, async () => {
        player.playAnimation(STOOPS);
        player.playSound(DOOR_OPENS);
        void showStage(player.instance, object, TRAPDOOR_OPEN, standsFor(6));
        await pDelay(1);
        const { x, y } = player.position;
        player.teleport(new Position(x, y + UNDERGROUND, 0));
    });
};

/**
 * daconia_coords.enum, in its order: the draw is from the second on, whose tile the first has as well.
 */
export const ROOTS_AT = [
    '2456,9886',
    '2456,9886',
    '2457,9881',
    '2455,9874',
    '2443,9878',
    '2439,9881',
    '2444,9893',
    '2452,9893',
    '2465,9891',
    '2468,9890',
    '2467,9896',
    '2473,9897',
    '2481,9904',
    '2485,9885',
    '2490,9889',
    '2467,9872',
];
export const ROOT_WITH_ROCK = { first: 1, last: ROOTS_AT.length - 1 } as const;
export const holdsRock = ({ x, y }: { x: number; y: number }, root: unknown): boolean => ROOTS_AT[Number(root)] === `${x},${y}`;

const findsNothing = (): string[] => {
    const roll = Math.floor(random() * 1000);
    if (roll < 2) {
        return ['You think you find something nice...', 'But it turns out to be nothing.'];
    }
    return [roll < 12 ? "You don't find anything interesting." : "You search the root but don't find anything."];
};

export const searchesRoot = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(STOOPS);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    const isHere =
        stageOf(player) === Stage.searchesRoots && holdsRock(object, player.getQuest(QUEST_ID).metadata.root) && !owns(player, ROCK);
    if (!isHere) {
        findsNothing().forEach(line => player.sendMessage(line));
        return;
    }
    if (!(await dialogue([player], [item => [ROCK, `You've found a Daconia Rock!`, THICK]]))) {
        return;
    }
    if (!player.giveItem({ itemId: gameId(ROCK), amount: 1 })) {
        await dialogue([player], [text => `You don't have enough space to hold the rock.`]);
    }
};

const PUSHES = 810;
const PART = 452;
const CLOSE = 453;
const PART_SOUND = 'rs:sound/tanglevine_appear';
const THROUGH = 2;

export const pushesRoots = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(PUSHES);
    if (!isDone(player)) {
        try {
            await player.delayManager.scriptDelay(0);
        } catch {
            return;
        }
        await dialogue([player], [text => `You push against the roots but they push back at you!`]);
        return;
    }
    const { instance } = player;
    await onObstacle(player, async () => {
        player.playSound(PART_SOUND);
        instance.animateGameObject(object, PART);
        await pDelay(2);
        await walkOver(player, 0, player.position.y < object.y ? THROUGH : -THROUGH);
        instance.animateGameObject(object, CLOSE);
    });
};
