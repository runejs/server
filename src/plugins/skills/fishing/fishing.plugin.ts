import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { random, randomBetween, rollBetween, streamOf } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { Mood } from '@plugins/quests/mesanim';
import * as data from '../../../../data/config/fishing.json';
import { FULL_PACK_SOUND } from '../full-pack';
import { type BigFish, landed } from './big-fish';
import { mayFishAt } from './spot-rules';

/**
 * Fishing, at the spots of 2006: net and bait at sea, lure and bait in rivers, cage and harpoon, big net and harpoon,
 * the lava eels, and the swamps' eels and frog spawn. Everything about it is data (data/config/fishing.json, from Lost City 377's 2004 scripts): what a
 * spot offers, the tool and bait each way needs, the ticks of the cast and of each roll, and the fish.
 */

type Method = (typeof data.methods)[keyof typeof data.methods] & {
    vessel?: { loaded: string; empty: string; snatched: string };
    tooLow?: string;
    full?: string;
    fish?: string[];
    /** What a catch says here, where that is not what it says elsewhere. */
    says?: Record<string, string | undefined>;
    haul?: { item: string; level: number; low: number; high: number; xp: number; message: string; big?: BigFish }[];
    /** One try in this many is followed by another cast, which puts the next try off by a tick. */
    recastOneIn?: number;
    start: { at: number; message?: string; animation?: number; sound?: string; soundDelay?: number }[];
};
type Tool = { missing: string; wrongSpot?: string; bait?: string; noBait?: string };
interface Water {
    /** Each option's way of fishing, by the option's name. */
    options: Record<string, string | undefined>;
    /** Each tool used on the spot: the way it fishes, or what is said; null for nothing interesting. */
    items: Record<string, string | null | undefined>;
    /** Lava: any other tool held over it burns up (data.burnsInLava). */
    burns?: boolean;
    /** From how many tiles away it is fished, where that is not from beside it. */
    reach?: number;
}
interface Spot extends Water {
    kind: string;
    npc: string;
    /** The stretch of water the spot moves about (data.moves). */
    moves: string;
    /** Who has all that is caught here, and what the catch is worth then. */
    goesTo?: { npc: string; words: string; xp: number };
}

const methods = data.methods as Record<string, Method>;
const tools = data.tools as Record<string, Tool>;
const fishes = data.fish as Record<string, { level: number; xp: number; low: number; high: number; message?: string; big?: BigFish }>;
const spots = data.spots as unknown as Spot[];
/** Water and lava fished as scenery: these never move. */
const fixedSpots = data.fixedSpots as unknown as (Water & { objects: string[] })[];
const burnsInLava = data.burnsInLava as Record<string, string | undefined>;
const spotsByNpc = new Map<string, Spot>(spots.map(spot => [spot.npc, spot]));

const level = (player: Player): number => player.skills.getLevel('fishing');

/** Whether the player can fish this way now: the level, the tool, the bait and room for a catch. Says why not. */
const ready = (player: Player, method: Method): boolean => {
    const quest = (method as { quest?: { id: string; stage: string } }).quest;
    if (quest && !questStageReached(questProgressOf(player, quest.id), quest.stage === 'complete' ? 'complete' : 1)) {
        // What such a player was told is not known (operator-rulings MF-20): nothing is said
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
    // The last of the bait leaves its slot to the fish it catches
    if (player.inventory.isFull() && !(tool.bait && player.inventory.amount(gameId(tool.bait)) === 1)) {
        player.sendMessage(method.full ?? data.full, true);
        player.playSound(FULL_PACK_SOUND);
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
const rollForFish = (player: Player, method: Method, goesTo?: Spot['goesTo']): void => {
    const catchable = (method.fish ?? []).filter(fish => fishes[fish].level <= level(player)).reverse();
    for (const fish of catchable) {
        const { low, high, xp } = fishes[fish];
        if (!statRandom(level(player), low, high)) {
            continue;
        }
        const { item, message } = landed({ item: fish, ...fishes[fish] });
        const bait = tools[method.tool].bait;
        if (bait) {
            takeOne(player, bait);
        }
        const said = (item === fish && method.says?.[fish]) || message;
        if (goesTo) {
            player.skills.addExp('fishing', goesTo.xp);
            if (said) {
                player.sendMessage(`${said.replace(/\.$/, '')} ${goesTo.words}`);
            }
            return;
        }
        player.giveItem(item);
        player.skills.addExp('fishing', xp);
        if (said) {
            player.sendMessage(said);
        }
        return;
    }
};

type Vessel = { loaded: string; empty: string; snatched: string };

/**
 * One try with the karambwan vessel: its karambwanji goes whether a karambwan takes the bait or not, leaving the vessel
 * empty either way (2006; the automatic refill came on 27 Oct 2016). False: nothing left to fish with.
 */
const rollWithVessel = (player: Player, method: Method, vessel: Vessel): void => {
    const slot = player.inventory.findIndex(gameId(vessel.loaded));
    if (slot === -1) {
        return;
    }
    player.inventory.set(slot, { itemId: gameId(vessel.empty), amount: 1 });
    const [fish] = method.fish ?? [];
    const { low, high, xp, message } = fishes[fish];
    if (!statRandom(level(player), low, high)) {
        player.sendMessage(vessel.snatched);
        return;
    }
    player.giveItem(fish);
    player.skills.addExp('fishing', xp);
    if (message) {
        player.sendMessage(message);
    }
};

/** Raw karambwanji on an empty karambwan vessel loads it. */
const loadVessel = ({ player, usedItem, usedWithItem }: ItemOnItemAction): void => {
    const vessel = methods.karambwan.vessel!;
    const emptySlot = [usedItem, usedWithItem].some(item => item.itemId === gameId(vessel.empty))
        ? player.inventory.findIndex(gameId(vessel.empty))
        : -1;
    if (emptySlot === -1) {
        return;
    }
    takeOne(player, 'rs:raw_karambwanji');
    player.inventory.set(emptySlot, { itemId: gameId(vessel.loaded), amount: 1 });
};

/** One cast of the big net: each thing in the sea has its own roll, so a cast can bring up several or none. */
const rollBigNet = (player: Player, method: Method): void => {
    for (const row of method.haul ?? []) {
        const { level: needed, low, high, xp } = row;
        if (needed > level(player) || !statRandom(level(player), low, high)) {
            continue;
        }
        const { item, message } = landed(row);
        if (!player.giveItem(item)) {
            return;
        }
        player.skills.addExp('fishing', xp);
        if (message) {
            player.sendMessage(message);
        }
    }
};

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    if (ticks <= 0) {
        return true;
    }
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.BATCH });
        return true;
    } catch {
        return false;
    }
};

/** What comes of a try in the place of a fish, with the tool in use. */
export type Try = (player: Player, tool: string) => void;

/**
 * Fishing one way at one spot: the cast (its messages, animation and sound on their ticks), then a roll every
 * `period` ticks until the player does something else, the spot moves on, or the tool, the bait or the room runs out.
 */
const fish = (player: Player, spot: Npc, method: Method, atTry?: Try): Promise<void> | void => {
    if (!mayFishAt(player, spot) || !ready(player, method)) {
        return;
    }
    const where = spot.position.copy();
    const kind = spot.key;
    // One that has become something else is fished no more: a whirlpool, that would take the tool
    return fishAt(player, method, () => spot.exists && spot.key === kind && spot.position.equals(where), spot, atTry);
};

/** Fishing where `stillThere` says the spot stands, as long as it does. */
const fishAt = async (player: Player, method: Method, stillThere: () => boolean, spot?: Npc, atTry?: Try): Promise<void> => {
    let now = 0;
    const until = async (tick: number): Promise<boolean> => {
        const waited = await wait(player, tick - now);
        now = tick;
        return waited;
    };
    /** Its messages, animation and sound, counted from tick `from`. */
    const cast = async (from: number): Promise<boolean> => {
        for (const step of method.start) {
            if (!(await until(from + step.at))) {
                return false;
            }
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
        return true;
    };
    if (!(await cast(0))) {
        return;
    }
    if (spot && !atTry) {
        // Whoever takes it, the fishing goes on (on film, by Lost City 377's note in freshfish.rs2)
        skillTurnTaken(player, { work: 'fishing', npc: spot, tool: method.tool });
    }
    let next = method.firstRoll;
    while (await until(next)) {
        if (!stillThere() || !ready(player, method)) {
            break;
        }
        player.playAnimation(method.animation);
        if (atTry) {
            atTry(player, method.tool);
        } else if (method.vessel) {
            // The vessel is spent on the try: the player loads it again by hand
            rollWithVessel(player, method, method.vessel);
            break;
        } else if (method.haul) {
            rollBigNet(player, method);
        } else {
            rollForFish(player, method, spot && spotsByNpc.get(spot.key)?.goesTo);
        }
        next = now + method.period;
        if (method.recastOneIn && random() * method.recastOneIn < 1) {
            next++;
            if (!(await cast(now))) {
                return;
            }
        } else if (!(await until(now + 1))) {
            // The rest is counted from the tick after the try, as in Lost City's scripts: from when it is read, if a level's box holds it
            break;
        }
    }
    player.stopAnimation();
};

/** The kinds of water whose spots may turn into something else and back, with what they are fished as meanwhile. */
export const kindOfSpot = (key: string): string | undefined => spotsByNpc.get(key)?.kind;

/** Fishes a spot that was `as` and is something else now, by its option or with a tool: the same ways, and `atTry` for each try. */
export const fishAs = (player: Player, npc: Npc, as: string, by: { option?: string; tool?: number }, atTry: Try): Promise<void> | void => {
    const spot = spotsByNpc.get(as);
    const way = spot?.options[by.option?.toLowerCase() ?? ''];
    if (spot && by.tool !== undefined) {
        return useTool(player, by.tool, spot, method => fish(player, npc, method, atTry));
    }
    return way ? fish(player, npc, methods[way], atTry) : undefined;
};

const onSpotOption = ({ player, npc, option }: NpcInteractionAction) => {
    const spot = spotsByNpc.get(npc.key);
    const way = spot?.options[option.toLowerCase()];
    if (!way) {
        return;
    }
    return fish(player, npc, methods[way]);
};

/** A tool that is not flame-proof, held over lava (Lost City's burnup_fishing_equipment). */
const burnUp = async (player: Player, itemId: number, name: string): Promise<void> => {
    player.playSound('rs:sound/fire_lit');
    player.removeFirstItem(itemId);
    await dialogue([player], [(item: unknown) => [itemId, `The ${name} burns up in the lava!`]]);
};

/** A tool used on a spot burns up, if that is lava, or fishes the way it is for, or says what is wrong with it there. */
const useTool = (
    player: Player,
    itemId: number,
    water: Water,
    fishThis: (method: Method) => Promise<void> | void,
): Promise<void> | void => {
    const key = findItem(itemId)?.key ?? '';
    const burnt = water.burns ? burnsInLava[key] : undefined;
    if (burnt) {
        return burnUp(player, itemId, burnt);
    }
    const answer = water.items[key];
    if (answer && methods[answer]) {
        return fishThis(methods[answer]);
    }
    const wrong = answer === null ? undefined : (answer ?? tools[key]?.wrongSpot);
    player.sendMessage(wrong ?? data.nothingInteresting, wrong !== undefined);
};

const onToolOnSpot = ({ player, npc, item }: ItemOnNpcAction) => {
    const spot = spotsByNpc.get(npc.key);
    if (!spot) {
        return;
    }
    return useTool(player, item.itemId, spot, method => fish(player, npc, method));
};

/**
 * The spots move on every 280 to 529 ticks to a free tile of their stretch of water, as 2004Scape's fishing spots
 * do. The timer waits on the spot's own queue, so a spot nobody is near stands still, as an NPC there would; the
 * rolls are their own, so they shift nothing else in a seeded world.
 */
const moveRoll = streamOf('fishing-spots');

/**
 * What is heard at the tile a spot leaves, and from how many tiles away: twice in that tick (OSRS, 361 of 436 moves seen from near by).
 *
 * UNVERIFIED (MT-85): that it was so in 2006. The cache has the sound by that name, in the fishing skill's own row (2600 to 2603), but Lost City
 * 377 has its spots move in silence. A film of the time, with the game's sound, by a fisher whose spot moves off would settle it.
 */
const SPLASH = 'rs:sound/fish_swim';
const SPLASH_HEARD = 5;
const splashes = ({ position, instance }: Npc): void => {
    for (let time = 0; time < 2; time++) {
        activeWorld.playLocationSound(position, instance.instanceId, SPLASH, 1, SPLASH_HEARD, SPLASH_HEARD);
    }
};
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
                splashes(npc);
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

/** Fishing at scenery: the Lava Maze's lava (Lost City's lavafish_loc.rs2) and the water by Baxtorian Falls (waterfall.rs2). */
const fishFixed = (player: Player, objectId: number, position: Position, method: Method): Promise<void> | void => {
    if (!ready(player, method)) {
        return;
    }
    return fishAt(player, method, () => activeWorld.findObjectAtLocation(player, objectId, position).object !== null);
};

/** The Master Fisher, at the Fishing Guild (Lost City's fishing_guild.rs2). */
const masterFisher = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const { level: needed, below, atOrAbove } = data.masterFisher;
    await dialogue([player, { npc, key: 'fisher' }], [fisher => [Mood.happy, level(player) < needed ? below : atOrAbove]]);
};

/** A casket from the big net, opened: coins, a gem, a talisman or half a key (Lost City's table). */
const openCasket = ({ player, itemSlot }: ItemInteractionAction): void => {
    player.removeItem(itemSlot);
    player.playSound(data.casket.sound);
    const roll = randomBetween(0, data.casket.outOf - 1);
    const row = data.casket.rows.find(each => roll < each.below)!;
    const find = row.item ?? 'rs:coins';
    player.giveItem(row.coins ? { itemId: gameId(find), amount: 2 ** randomBetween(1, 6) * 10 } : find);
    void dialogue([player], [(item: unknown) => [gameId(find), row.message]]);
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
        ...spots.flatMap(({ npc: npcs, reach: approachRange }): PluginHook[] => [
            { type: 'npc_interaction', npcs, walkTo: true, approachRange, handler: onSpotOption },
            { type: 'item_on_npc', npcs, itemIds: Object.keys(tools), walkTo: true, approachRange, handler: onToolOnSpot },
        ]),
        ...fixedSpots.flatMap((spot): PluginHook[] => [
            {
                type: 'object_interaction',
                objectIds: spot.objects,
                options: Object.keys(spot.options),
                walkTo: true,
                approachRange: spot.reach,
                handler: ({ player, object, position, option }: ObjectInteractionAction) =>
                    fishFixed(player, object.objectId, position, methods[spot.options[option.toLowerCase()]!]),
            },
            {
                type: 'item_on_object',
                objectIds: spot.objects,
                itemIds: Object.keys(tools),
                walkTo: true,
                approachRange: spot.reach,
                handler: ({ player, object, position, item }: ItemOnObjectAction) =>
                    useTool(player, item.itemId, spot, method => fishFixed(player, object.objectId, position, method)),
            },
        ]),
        { type: 'item_interaction', itemIds: 'rs:casket', options: 'open', handler: openCasket },
        {
            type: 'item_on_item',
            items: [{ item1: gameId('rs:raw_karambwanji'), item2: gameId('rs:karambwan_vessel') }],
            handler: loadVessel,
        },
        {
            type: 'npc_interaction',
            npcs: data.masterFisher.npc,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: masterFisher,
        },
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
