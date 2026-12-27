import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { PluginHook } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { Position as Tile } from '@engine/world/position';

/**
 * What the events do to a tool: a head that flies off its handle, and a blade that is broken. The items and the lines are Lost City
 * 377's (macro_event_lost_pickaxe.rs2, macro_event_lost_axe.rs2, antimacro.obj), whose item ids are ours.
 */
export interface Tool {
    whole: string;
    broken: string;
    /** What flies off, for the handle to have back. None can lose what has none. */
    head: string;
}

const MAIN_HAND = equipmentIndex('main_hand');

/** Whether the player wields the item: a tool is taken from the hand before the pack (Lost City looks there first). */
const wields = (player: Player, item: number): boolean => player.equipment.items[MAIN_HAND]?.itemId === item;

/** Puts another thing in the place of a tool, in the hand or the pack, so there is always room. False when it is not there. */
export const changeTool = (player: Player, from: string, to: string): boolean => {
    const [old, next] = [gameId(from), gameId(to)];
    if (wields(player, old)) {
        void player.equipmentEvent(old, 'unequip', 'main_hand');
        player.equipment.set(MAIN_HAND, { itemId: next, amount: 1 });
        void player.equipmentEvent(next, 'equip', 'main_hand');
        player.equipmentChanged();
        return true;
    }
    const slot = player.inventory.findIndex(old);
    if (slot === -1) {
        return false;
    }
    player.inventory.set(slot, { itemId: next, amount: 1 });
    return true;
};

const DIRECTIONS: [number, number][] = [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
];
const FARTHEST = 7;

/**
 * Where a head lands: one to seven tiles off, in a straight line the player could walk, so that it is never out of their reach
 * (map_findsquare with a line of walk). Null when they are shut in on every side.
 */
export const landingFor = (player: Player): Position | null => {
    const open = DIRECTIONS.map(([dx, dy]) => {
        const line: Position[] = [];
        let at = player.position;
        for (let step = 1; step <= FARTHEST; step++) {
            const next = new Tile(at.x + dx, at.y + dy, at.level);
            if (!player.pathfinding.canStep(at, next)) {
                break;
            }
            line.push(next);
            at = next;
        }
        return line;
    }).filter(line => line.length > 0);
    if (open.length === 0) {
        return null;
    }
    const line = open[randomBetween(0, open.length - 1)];
    return line[randomBetween(0, line.length - 1)];
};

/** How long a head lies there: Lost City's drops do as long, and others see it halfway through (Jagex's article says that they do). */
const LIES_TICKS = 200;
/** Lost City's coord_projectile(…, 35, 0, 14, 16, -2, 64, 10): it leaves after 14 cycles, and takes ten a tile. */
const HEADS_FLIGHT: Flight = { from: 35, to: 0, delay: 14, slope: 16, length: -2, offset: 64, step: 10 };
// UNVERIFIED (MT-64), heard in no recording and on no film: attach_handle, lost_pickaxe by Lost City 377 alone.
const LOST_SOUND = 'rs:sound/lost_pickaxe';

/** How a thing flies from somebody to a tile, by a projectile's numbers. */
export interface Flight {
    from: number;
    to: number;
    delay: number;
    slope: number;
    length: number;
    offset: number;
    step: number;
}

/** Shows a thing flying from somebody to a tile, to all who are near. Gives the client cycles until it lands. */
export const fliesTo = (thrower: Actor, lands: Position, graphic: number, flight: Flight): number => {
    const from = thrower.position;
    const distance = Math.max(Math.abs(lands.x - from.x), Math.abs(lands.y - from.y));
    const cycles = flight.delay + flight.length + distance * flight.step;
    for (const viewer of activeWorld.findNearbyPlayers(from, 32, thrower.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            lands.x - from.x,
            lands.y - from.y,
            graphic,
            flight.from,
            flight.to,
            cycles,
            0,
            flight.delay,
            flight.slope,
            flight.offset,
        );
    }
    return cycles;
};

export interface HeadFlight {
    tool: Pick<Tool, 'whole' | 'head'>;
    handle: string;
    animation: number;
    sound?: string;
    /** What is seen to fly, where the cache has it. */
    graphic?: number;
    says?: string;
}

/** The head flies off as the player swings. They keep the handle, and it is the head's owner who sees it first. */
export const headFliesOff = async (
    player: Player,
    { tool, handle, animation, sound = LOST_SOUND, graphic, says }: HeadFlight,
    lands: Position,
): Promise<void> => {
    if (!changeTool(player, tool.whole, handle)) {
        return;
    }
    const { instance } = player;
    player.playAnimation(animation);
    player.playSound(sound);
    if (says) {
        player.sendMessage(says);
    }
    const cycles = graphic === undefined ? 0 : fliesTo(player, lands, graphic, HEADS_FLIGHT);
    // One who logs out while it is in the air has it whole again: it would lie there for anybody
    const stays = player.onLogout(() => changeTool(player, handle, tool.whole));
    try {
        await player.delayManager.scriptDelay(Math.floor(cycles / 60));
    } catch {
        return;
    } finally {
        stays();
    }
    instance.spawnWorldItem({ itemId: gameId(tool.head), amount: 1 }, lands, { owner: player, expires: LIES_TICKS });
};

const ATTACH_SOUND = 'rs:sound/attach_handle';

/** A head used on its handle, or the handle on it, is the tool again. */
export const mendsWith = (handle: string, tools: readonly Pick<Tool, 'whole' | 'head'>[]): PluginHook[] =>
    tools.map(tool => ({
        type: 'item_on_item',
        items: [{ item1: tool.head, item2: handle }],
        handler: ({ player, usedItem, usedSlot, usedWithSlot }: ItemOnItemAction) => {
            const headSlot = usedItem.itemId === gameId(tool.head) ? usedSlot : usedWithSlot;
            const handleSlot = headSlot === usedSlot ? usedWithSlot : usedSlot;
            player.inventory.remove(handleSlot);
            player.inventory.set(headSlot, { itemId: gameId(tool.whole), amount: 1 });
            player.playSound(ATTACH_SOUND);
            player.sendMessage('You carefully attach the two pieces together.');
        },
    }));

const metals = (kind: 'pickaxe' | 'axe', broken: Record<string, string>): Tool[] =>
    Object.entries(broken).map(([metal, piece]) => ({
        whole: `rs:${metal}_${kind}`,
        broken: `rs:broken_${kind}${piece}`,
        head: `rs:${metal}_${kind === 'pickaxe' ? 'pick' : 'axe'}_head`,
    }));

export const PICKAXE_HANDLE = 'rs:pickaxe_handle';
export const PICKAXE_TOOLS = metals('pickaxe', { bronze: '', iron: ':470', steel: ':472', mithril: ':474', adamant: ':476', rune: ':478' });

export const AXE_HANDLE = 'rs:axe_handle';
export const AXE_TOOLS = metals('axe', {
    bronze: '',
    iron: ':496',
    steel: ':498',
    black: ':500',
    mithril: ':502',
    adamant: ':504',
    rune: ':506',
    dragon: ':6741',
});

export const toolOf = (tools: readonly Tool[], itemId: number | undefined): Tool | undefined =>
    itemId === undefined ? undefined : tools.find(tool => gameId(tool.whole) === itemId);
