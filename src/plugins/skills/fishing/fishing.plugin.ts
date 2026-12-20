import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween, rollBetween, streamOf } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import * as data from '../../../../data/config/fishing.json';

/**
 * Fishing, at the spots of 2006: net and bait at sea, lure and bait in rivers, cage and harpoon, big net and harpoon,
 * and the lava eels. Everything about it is data (data/config/fishing.json, from Lost City 377's 2004 scripts): what a
 * spot offers, the tool and bait each way needs, the ticks of the cast and of each roll, and the fish.
 */

type Method = (typeof data.methods)[keyof typeof data.methods] & {
    tooLow?: string;
    full?: string;
    fish?: string[];
    haul?: { item: string; level: number; low: number; high: number; xp: number; message: string }[];
    start: { at: number; message?: string; animation?: number; sound?: string; soundDelay?: number }[];
};
type Tool = { missing: string; wrongSpot?: string; bait?: string; noBait?: string };
interface Spot {
    kind: string;
    npc: string;
    /** Each option's way of fishing, by the option's name. */
    options: Record<string, string | undefined>;
    /** Each tool used on the spot: the way it fishes, or what is said. */
    items: Record<string, string | undefined>;
    /** The stretch of water the spot moves about (data.moves). */
    moves: string;
}

const methods = data.methods as Record<string, Method>;
const tools = data.tools as Record<string, Tool>;
const fishes = data.fish as Record<string, { level: number; xp: number; low: number; high: number; message: string }>;
const spots = data.spots as unknown as Spot[];
const spotsByNpc = new Map<string, Spot>(spots.map(spot => [spot.npc, spot]));

const level = (player: Player): number => player.skills.getLevel('fishing');

/** Whether the player can fish this way now: the level, the tool, the bait and room for a catch. Says why not. */
const ready = (player: Player, method: Method): boolean => {
    const quest = (method as { quest?: { id: string; stage: string; refusal: string } }).quest;
    if (quest && !questStageReached(questProgressOf(player, quest.id), quest.stage === 'complete' ? 'complete' : 1)) {
        player.sendMessage(quest.refusal, true);
        return false;
    }
    if (level(player) < method.level) {
        player.sendMessage(method.tooLow ?? `You need a Fishing level of ${method.level} to fish here.`, true);
        return false;
    }
    const tool = tools[method.tool];
    if (!player.hasItemOnPerson(method.tool)) {
        player.sendMessage(tool.missing, true);
        return false;
    }
    if (tool.bait && !player.hasItemInInventory(tool.bait)) {
        player.sendMessage(tool.noBait ?? "You don't have any bait left.", true);
        return false;
    }
    if (player.inventory.isFull()) {
        player.sendMessage(method.full ?? data.full, true);
        return false;
    }
    return true;
};

/** One of a stack from the inventory, as a bait or a feather goes with a catch. */
const takeOne = (player: Player, item: string): void => {
    const slot = player.inventory.findIndex(item);
    const stack = slot === -1 ? null : player.inventory.items[slot];
    if (!stack) {
        return;
    }
    if (stack.amount > 1) {
        player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - 1 });
    } else {
        player.inventory.remove(slot);
    }
};

/** One roll for a fish, the best the player can catch first (2004Scape's ~fish_roll); the bait goes with a catch. */
const rollForFish = (player: Player, method: Method): void => {
    const catchable = (method.fish ?? []).filter(fish => fishes[fish].level <= level(player)).reverse();
    for (const fish of catchable) {
        const { low, high, xp, message } = fishes[fish];
        if (!statRandom(level(player), low, high)) {
            continue;
        }
        const bait = tools[method.tool].bait;
        if (bait) {
            takeOne(player, bait);
        }
        player.giveItem(fish);
        player.skills.addExp('fishing', xp);
        player.sendMessage(message);
        return;
    }
};

/** One cast of the big net: each thing in the sea has its own roll, so a cast can bring up several or none. */
const rollBigNet = (player: Player, method: Method): void => {
    for (const { item, level: needed, low, high, xp, message } of method.haul ?? []) {
        if (needed > level(player) || !statRandom(level(player), low, high)) {
            continue;
        }
        if (!player.giveItem(item)) {
            return;
        }
        player.skills.addExp('fishing', xp);
        player.sendMessage(message);
    }
};

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    if (ticks <= 0) {
        return true;
    }
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/**
 * Fishing one way at one spot: the cast (its messages, animation and sound on their ticks), then a roll every
 * `period` ticks until the player does something else, the spot moves on, or the tool, the bait or the room runs out.
 */
const fish = async (player: Player, spot: Npc, method: Method): Promise<void> => {
    if (!ready(player, method)) {
        return;
    }
    const where = spot.position.copy();
    let now = 0;
    for (const step of method.start) {
        if (!(await wait(player, step.at - now))) {
            return;
        }
        now = step.at;
        if (step.message) {
            player.sendMessage(step.message);
        }
        if (step.animation !== undefined) {
            player.playAnimation(step.animation);
        }
        if (step.sound) {
            player.playSound(step.sound, 1, step.soundDelay ?? 0);
        }
    }
    let next = method.firstRoll;
    while (await wait(player, next - now)) {
        now = next;
        if (!spot.exists || !spot.position.equals(where) || !ready(player, method)) {
            break;
        }
        player.playAnimation(method.animation);
        if (method.haul) {
            rollBigNet(player, method);
        } else {
            rollForFish(player, method);
        }
        next = now + method.period;
    }
    player.stopAnimation();
};

const onSpotOption = ({ player, npc, option }: NpcInteractionAction) => {
    const spot = spotsByNpc.get(npc.key);
    const way = spot?.options[option.toLowerCase()];
    if (!way) {
        return;
    }
    return fish(player, npc, methods[way]);
};

/** A tool used on a spot fishes the way it is for, or says what is wrong with it there. */
const onToolOnSpot = ({ player, npc, item }: ItemOnNpcAction) => {
    const spot = spotsByNpc.get(npc.key);
    if (!spot) {
        return;
    }
    const key = findItem(item.itemId)?.key ?? '';
    const answer = spot.items[key];
    if (answer && methods[answer]) {
        return fish(player, npc, methods[answer]);
    }
    player.sendMessage(answer ?? tools[key]?.wrongSpot ?? data.nothingInteresting, Boolean(answer ?? tools[key]?.wrongSpot));
};

/**
 * The spots move on every 280 to 529 ticks to a free tile of their stretch of water, as 2004Scape's fishing spots
 * do. The timer waits on the spot's own queue, so a spot nobody is near stands still, as an NPC there would; the
 * rolls are their own, so they shift nothing else in a seeded world.
 */
const moveRoll = streamOf('fishing-spots');
const spotNpcs = new Set<Npc>();

const occupied = (tile: Position): boolean => [...spotNpcs].some(other => other.exists && other.position.equals(tile));

const wander = async (npc: Npc, moves: number[][]): Promise<void> => {
    spotNpcs.add(npc);
    try {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: rollBetween(moveRoll, data.move.everyLow, data.move.everyHigh), pausable: true });
            const free = moves.map(([x, y, z]) => new Position(x, y, z)).filter(tile => !occupied(tile));
            if (free.length === 0) {
                continue;
            }
            const to = free[rollBetween(moveRoll, 0, free.length - 1)];
            await npc.tickQueue.requestTicks({ ticks: data.move.delayTicks, pausable: true });
            if (npc.exists && !occupied(to)) {
                npc.teleport(to);
            }
        }
    } catch {
        // The spot left the world
    } finally {
        spotNpcs.delete(npc);
    }
};

const movesOf = data.moves as Record<string, number[][]>;

/** A casket from the big net, opened: coins, a gem, a talisman or half a key (Lost City's table). */
const openCasket = ({ player, itemSlot }: ItemInteractionAction): void => {
    player.removeItem(itemSlot);
    player.playSound(data.casket.sounds.open);
    const roll = randomBetween(0, data.casket.outOf - 1);
    const row = data.casket.rows.find(each => roll < each.below)!;
    if (row.coins) {
        player.giveItem({ itemId: gameId('rs:coins'), amount: 2 ** randomBetween(1, 6) * 10 });
    } else {
        player.giveItem(row.item!);
    }
    player.playSound(data.casket.sounds.found);
    player.sendMessage(row.message);
};

/** An oyster from the big net, opened: a pearl, or an empty shell. */
const openOyster = ({ player, itemSlot }: ItemInteractionAction): void => {
    player.removeItem(itemSlot);
    player.sendMessage(data.oyster.message);
    player.giveItem(randomBetween(0, data.oyster.outOf - 1) < data.oyster.pearlBelow ? data.oyster.pearl : data.oyster.empty);
};

export default {
    pluginId: 'rs:fishing',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: spots.map(spot => spot.npc),
            walkTo: true,
            handler: onSpotOption,
        },
        {
            type: 'item_on_npc',
            npcs: spots.map(spot => spot.npc),
            itemIds: Object.keys(tools),
            walkTo: true,
            handler: onToolOnSpot,
        },
        { type: 'item_interaction', itemIds: 'rs:casket', options: 'open', handler: openCasket },
        { type: 'item_interaction', itemIds: 'rs:oyster', options: 'open', handler: openOyster },
        {
            type: 'npc_init',
            npcs: spots.map(spot => spot.npc),
            handler: ({ npc }: { npc: Npc }) => {
                const moves = movesOf[spotsByNpc.get(npc.key)?.moves ?? ''];
                if (moves?.length) {
                    void wander(npc, moves);
                }
            },
        },
    ],
} as ContentPlugin;
