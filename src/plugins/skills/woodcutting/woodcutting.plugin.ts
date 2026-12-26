import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType, turnClock } from '@engine/world/actor/tick-queue';
import { objectStillThere } from '@engine/world/map/object-presence';
import { Position } from '@engine/world/position';
import { rollBirdsNestType } from '@engine/world/skill-util/harvest-roll';
import { playersOnline, respawnTicks } from '@engine/world/skill-util/respawn';
import type { LandscapeObject } from '@runejs/filestore';
import { FULL_PACK_SOUND } from '../full-pack';
import { bestAxe } from './axes';
import { rollChop } from './chance';
import {
    ALL_TREES,
    AXES,
    type Axe,
    CHOP_CYCLE_TICKS,
    MACHETE_ITEM,
    NEST_CHANCE,
    type Tree,
    WOODCUTTING_SOUNDS,
    treeFor,
    treeIds,
} from './woodcutting.constants';

/**
 * A machete swung at jungle: it has no level of its own, and cuts as a bronze axe would.
 */
const MACHETE: Axe = { itemId: MACHETE_ITEM, level: 1, animationId: 879, metal: 'bronze' };

/**
 * What the player will cut this tree with: the best axe they carry or wield and have the level to swing, or the
 * machete for jungle. Null, with the reason sent, when they have nothing that will do.
 */
const bestTool = (player: Player, tree: Tree): Axe | null => {
    if (tree.tool === 'machete') {
        if (player.hasItemOnPerson(MACHETE_ITEM)) {
            return MACHETE;
        }
        player.sendMessage('You need a machete to cut through the jungle.');
        return null;
    }
    const axe = bestAxe(player);
    if (!axe) {
        // OSRS sends both lines (one message with a break); Lost City two. The 435 chat takes them as two
        player.sendMessage('You need an axe to chop down this tree.');
        player.sendMessage('You do not have an axe which you have the woodcutting level to use.');
    }
    return axe;
};

const logsName = (tree: Tree): string => (tree.logs ? (findItem(tree.logs)?.name.toLowerCase() ?? 'logs') : 'logs');

/** An open tile beside the player, or their own when there is none (Lost City's map_findsquare, a tile away). */
const besidePlayer = (player: Player): Position => {
    const { x, y, level } = player.position;
    const open = [-1, 0, 1]
        .flatMap(dx => [-1, 0, 1].map(dy => new Position(x + dx, y + dy, level)))
        .filter(tile => !tile.equals(player.position) && player.pathfinding.canMoveTo(player.position, tile));
    return open.length > 0 ? open[randomBetween(0, open.length - 1)] : player.position;
};

/**
 * A nest lands beside the player, theirs alone while it lies there. It falls in silence and in plain text: its sound is of
 * 2017 and its red of 2016 (the OSRS wiki's Bird nest, Changes).
 */
export const dropNest = (player: Player): void => {
    player.instance.spawnWorldItem(rollBirdsNestType(), besidePlayer(player), { owner: player, expires: NEST_LIFETIME_TICKS });
    player.sendMessage("A bird's nest falls out of the tree.");
};

/** Lost City 377's; OSRS made it four times as long in 2022. */
const NEST_LIFETIME_TICKS = 50;

/**
 * The tree falls: a stump stands in its place until it regrows, sooner on a busy world.
 */
const fell = (player: Player, tree: LandscapeObject, treeData: Tree): void => {
    const stump = treeData.objects.get(tree.objectId);
    if (stump) {
        player.playSound(WOODCUTTING_SOUNDS.TREE_FALLS);
        player.instance.replaceGameObject(stump, tree, regrowsIn(treeData));
    }
};

/** How many ticks a stump of the kind stands now. */
const regrowsIn = ({ respawn: { low, high } }: Tree): number => respawnTicks(randomBetween(low, high), playersOnline());

/**
 * Lost City's `%action_delay`: the world tick of the player's next roll. It outlives one click, so a player who clicks the
 * tree again before the roll comes swings at once and still rolls on the tick they would have (recorded, OSRS cap1540 t114
 * to t122).
 */
const nextRoll = new WeakMap<Player, number>();

/** One go at a tree, from the click until the axe stops. */
interface Chop {
    /** The tree on the map; none for one that a player has grown. */
    tree?: LandscapeObject;
    player: Player;
    treeData: Tree;
    /** The tree is still there. */
    stands: () => boolean;
    falls: () => void;
    swinging: boolean;
    /** The player did something else, or a box opened that is not a level's. */
    interrupted: boolean;
}

/**
 * A tick on, whether the chop still goes: a box that opens in the very tick the wait ends stops it too. A level's box does not, but holds
 * the axe until it is read, and the next roll is a full turn after that (QueueType.BATCH).
 */
const nextTick = async (chop: Chop): Promise<boolean> => {
    try {
        await chop.player.tickQueue.requestTicks({ ticks: 1, type: QueueType.BATCH });
    } catch {
        return false;
    }
    return !chop.interrupted && chop.stands();
};

/** Lost City's checks, before the first swing and again every tick: the level, room for the logs, an axe. Says why not. */
export const readyToSwing = (player: Player, treeData: Tree): Axe | null => {
    if (player.skills.getLevel('woodcutting') < treeData.level) {
        player.sendMessage(
            treeData.tool === 'machete'
                ? `You need a Woodcutting level of ${treeData.level} to cut through this jungle.`
                : `You need a Woodcutting level of ${treeData.level} to chop down this tree.`,
        );
        return null;
    }
    if (treeData.logs && player.inventory.isFull()) {
        player.sendMessage(`Your inventory is too full to hold any more ${logsName(treeData)}.`);
        player.playSound(FULL_PACK_SOUND);
        return null;
    }
    return bestTool(player, treeData);
};

const swing = (chop: Chop, axe: Axe): void => {
    const { player } = chop;
    chop.swinging = true;
    player.playAnimation(axe.animationId);
    player.playSound(WOODCUTTING_SOUNDS.CHOP);
};

/** A roll is due: the log, the XP and now and then a nest. True when the tree came down with it. */
const roll = ({ player, treeData, falls }: Chop, axe: Axe): boolean => {
    if (!rollChop(treeData, axe, player.skills.getLevel('woodcutting'))) {
        return false;
    }
    if (treeData.logs) {
        player.giveItem(treeData.logs);
        player.sendMessage(`You get some ${logsName(treeData)}.`);
        if (random() < NEST_CHANCE) {
            dropNest(player);
        }
    } else {
        player.sendMessage('You cut through the jungle.');
    }
    player.skills.addExp('woodcutting', treeData.experience);

    if (random() >= treeData.fallChance) {
        return false;
    }
    falls();
    return true;
};

/**
 * Lost City's `attempt_cut_tree`. With no roll pending it sets the next one three ticks on and comes back the next tick
 * (`p_oploc(1)`), checking everything again; then the axe swings, with its line. So the first swing is a tick after the
 * op, two after the last step of a walk (live OSRS agrees, in 77 of 77 recordings), and the first roll two ticks after the
 * swing (recorded, OSRS cap1540 t62 and t64, t104 and t106).
 *
 * @returns Whether the chopping goes on.
 */
const firstSwing = async (chop: Chop): Promise<boolean> => {
    const { player, treeData } = chop;
    for (;;) {
        const axe = readyToSwing(player, treeData);
        if (!axe || skillTurnTaken(player, { work: 'woodcutting', object: chop.tree })) {
            return false;
        }
        const now = turnClock.tick;
        const due = nextRoll.get(player) ?? Number.NEGATIVE_INFINITY;
        if (due < now) {
            nextRoll.set(player, now + CHOP_CYCLE_TICKS - 1);
            if (!(await nextTick(chop))) {
                return false;
            }
            continue;
        }
        swing(chop, axe);
        player.sendMessage(treeData.tool === 'machete' ? 'You swing your machete at the jungle.' : 'You swing your axe at the tree.');
        return !(due === now && roll(chop, axe));
    }
};

/**
 * Lost City's `cut_tree`, once a tick: the checks, and on the roll's tick the axe swings again and the roll is made. The
 * tick after a roll sets the next one, so rolls come four ticks apart.
 */
const keepChopping = async (chop: Chop): Promise<void> => {
    const { player, treeData } = chop;
    while (await nextTick(chop)) {
        const axe = readyToSwing(player, treeData);
        if (!axe) {
            return;
        }
        const now = turnClock.tick;
        const due = nextRoll.get(player) ?? Number.NEGATIVE_INFINITY;
        if (due < now) {
            nextRoll.set(player, now + CHOP_CYCLE_TICKS - 1);
        } else if (due === now) {
            swing(chop, axe);
            if (roll(chop, axe)) {
                return;
            }
        }
    }
};

/** A tree that is one player's own, and no object of its own (one they have grown): how it stands, and what comes of felling it. */
export interface OwnTree {
    /** The kind of tree, by its logs. */
    logs: string;
    stands: () => boolean;
    /** It is down, and would stand again so many ticks on. */
    falls: (ticks: number) => void;
}

export const chopsOwnTree = async (player: Player, { logs, stands, falls }: OwnTree): Promise<void> => {
    const treeData = ALL_TREES.find(tree => tree.logs === logs);
    if (treeData) {
        await chops({
            player,
            treeData,
            stands,
            falls: () => {
                player.playSound(WOODCUTTING_SOUNDS.TREE_FALLS);
                falls(regrowsIn(treeData));
            },
        });
    }
};

/** Clicking "Chop down" and using an axe on the tree both start here. */
const startWoodcutting = async ({ player, object: tree }: { player: Player; object: LandscapeObject }): Promise<void> => {
    const treeData = treeFor(tree.objectId);
    if (treeData) {
        await chops({
            player,
            treeData,
            tree,
            stands: () => objectStillThere(player, tree),
            falls: () => fell(player, tree, treeData),
        });
    }
};

const chops = async (how: Pick<Chop, 'player' | 'treeData' | 'tree' | 'stands' | 'falls'>): Promise<void> => {
    const { player } = how;
    const chop: Chop = { ...how, swinging: false, interrupted: false };
    const stop = (): void => {
        if (chop.swinging) {
            chop.swinging = false;
            player.stopAnimation();
        }
    };
    // Stopped at once, so that the axe of another click's chop is not
    const interruption = player.interrupted$.subscribe(reason => {
        if (reason === 'interface' && player.interfaceState.tellsOfALevel) {
            return;
        }
        chop.interrupted = true;
        stop();
    });
    if (await firstSwing(chop)) {
        await keepChopping(chop);
    }
    interruption.unsubscribe();
    stop();
};

/**
 * Achey trees offer "Chop", jungle offers "Chop-down", every other tree offers "Chop down".
 */
const CHOP_OPTIONS = ['chop down', 'chop', 'chop-down'];

export default {
    pluginId: 'rs:woodcutting',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: treeIds(),
            options: CHOP_OPTIONS,
            handler: startWoodcutting,
            walkTo: true,
        },
        // An axe on a tree and a machete on the jungle: the other way round nothing happens (Lost City's [oplocu,_tree])
        ...(['axe', 'machete'] as const).map(tool => ({
            type: 'item_on_object',
            objectIds: ALL_TREES.filter(tree => tree.tool === tool).flatMap(tree => [...tree.objects.keys()]),
            itemIds: tool === 'axe' ? AXES.map(axe => axe.itemId) : [MACHETE_ITEM],
            handler: startWoodcutting,
            walkTo: true,
        })),
    ],
} as ContentPlugin;
