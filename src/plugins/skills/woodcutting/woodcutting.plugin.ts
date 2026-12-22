import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { rollBirdsNestType } from '@engine/world/skill-util/harvest-roll';
import type { LandscapeObject } from '@runejs/filestore';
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
const MACHETE: Axe = { itemId: MACHETE_ITEM, level: 1, animationId: 879, speed: AXES[AXES.length - 1].speed };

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

const stillStanding = (player: Player, tree: LandscapeObject): boolean => {
    const { mods } = player.instance.getTileModifications(new Position(tree.x, tree.y, tree.level));
    return !mods.hiddenObjects.some(hidden => hidden.objectId === tree.objectId);
};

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
 * The tree falls: a stump stands in its place until it regrows.
 */
const fell = (player: Player, tree: LandscapeObject, treeData: Tree): void => {
    const stump = treeData.objects.get(tree.objectId);
    if (!stump) {
        return;
    }
    player.playSound(WOODCUTTING_SOUNDS.TREE_FALLS);
    player.instance.replaceGameObject(stump, tree, randomBetween(treeData.respawn.low, treeData.respawn.high));
};

/**
 * One swing after another, four ticks each, until the inventory fills, the tree falls, or something interrupts
 * the player. Every swing re-sends the axe animation, which is exactly as long as the cycle, and plays a chop.
 */
const chop = async (player: Player, tree: LandscapeObject, treeData: Tree, axe: Axe): Promise<void> => {
    while (stillStanding(player, tree)) {
        if (treeData.logs && player.inventory.isFull()) {
            player.sendMessage(`Your inventory is too full to hold any more ${logsName(treeData)}.`);
            break;
        }

        player.playAnimation(axe.animationId);
        player.playSound(WOODCUTTING_SOUNDS.CHOP);

        try {
            await player.tickQueue.requestTicks({ ticks: CHOP_CYCLE_TICKS, type: QueueType.WEAK });
        } catch {
            break;
        }

        if (!stillStanding(player, tree) || !rollChop(treeData, axe, player.skills.getLevel('woodcutting'))) {
            continue;
        }

        if (treeData.logs) {
            if (!player.giveItem(treeData.logs)) {
                continue;
            }
            player.sendMessage(`You get some ${logsName(treeData)}.`);
            if (random() < NEST_CHANCE) {
                dropNest(player);
            }
        } else {
            player.sendMessage('You cut through the jungle.');
        }
        player.skills.addExp('woodcutting', treeData.experience);

        if (random() < treeData.fallChance) {
            fell(player, tree, treeData);
            break;
        }
    }

    player.stopAnimation();
};

/**
 * Clicking "Chop down" and using an axe on the tree both start here.
 */
/**
 * The tick between deciding to cut and the first swing (2004Scape's p_oploc(1) in attempt_cut_tree).
 */
const FIRST_SWING_DELAY_TICKS = 1;

const startWoodcutting = async ({ player, object: tree }: { player: Player; object: LandscapeObject }): Promise<void> => {
    const treeData = treeFor(tree.objectId);
    if (!treeData) {
        return;
    }

    if (player.skills.getLevel('woodcutting') < treeData.level) {
        player.sendMessage(
            treeData.tool === 'machete'
                ? `You need a Woodcutting level of ${treeData.level} to cut through this jungle.`
                : `You need a Woodcutting level of ${treeData.level} to chop down this tree.`,
        );
        return;
    }

    const axe = bestTool(player, treeData);
    if (!axe) {
        return;
    }

    if (treeData.logs && player.inventory.isFull()) {
        player.sendMessage(`Your inventory is too full to hold any more ${logsName(treeData)}.`);
        return;
    }

    // The first swing comes a tick after the checks: 2004Scape's attempt_cut_tree sets the skill clock and queues the
    // op again (p_oploc(1), "gets delayed by a tick"), so the swing is two ticks after a walk ends and one when the
    // player already stands at the tree. Live OSRS agrees: +2 after the last step in 77 of 77 recordings
    try {
        await player.tickQueue.requestTicks({ ticks: FIRST_SWING_DELAY_TICKS, type: QueueType.WEAK });
    } catch {
        return;
    }
    if (!stillStanding(player, tree)) {
        return;
    }
    player.sendMessage(treeData.tool === 'machete' ? 'You swing your machete at the jungle.' : 'You swing your axe at the tree.');
    await chop(player, tree, treeData, axe);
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
