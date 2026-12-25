import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { getItemFromContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from './give-or-drop';

/**
 * The clockwork toys of 31 May 2006: wound up, let go and caught. Lines, sounds, the first step on the tick of the release,
 * the soldier's fall and what a doll leaves behind are recorded (OSRS 2598; a video of August 2007).
 *
 * UNVERIFIED (MF-54): the direction a toy sets off in, how the doll and the mouse turn (two dolls' 109 recorded steps, with 13 turns in the open), and the
 * soldier's and the mouse's time, which is the doll's. A recording of each let run to its end would settle them.
 *
 * UNVERIFIED (MF-55): the XP is the RuneScape wiki's of autumn 2007 and the odds are Jagex's of 2025. That only the owner
 * can catch a toy is that wiki's "seems to be", and no miss is recorded. A 2006 video of a miss would settle most of it.
 */
interface Toy {
    unwound: string;
    wound: string;
    npc: string;
    name: string;
    /** Goes straight on until something stops it, then falls over. */
    marches?: boolean;
    /** Its clockwork is heard on every step, and not only as it sets off. */
    ticksOnEveryStep: boolean;
    /** Its Agility odds out of 256 at levels 1 and 99. Without them a toy is simply picked up. */
    odds?: { low: number; high: number };
    xp: { caught: number; missed: number };
    caughtLine?: string;
}

const TOYS: Toy[] = [
    {
        unwound: 'rs:toy_soldier',
        wound: 'rs:toy_soldier_wound',
        npc: 'rs:toy_soldier',
        name: 'soldier',
        marches: true,
        ticksOnEveryStep: true,
        xp: { caught: 0, missed: 0 },
    },
    {
        unwound: 'rs:toy_doll',
        wound: 'rs:toy_doll_wound',
        npc: 'rs:toy_doll',
        name: 'doll',
        ticksOnEveryStep: true,
        odds: { low: 180, high: 250 },
        xp: { caught: 15, missed: 0 },
    },
    {
        unwound: 'rs:toy_mouse',
        wound: 'rs:toy_mouse_wound',
        npc: 'rs:toy_mouse',
        name: 'mouse',
        ticksOnEveryStep: false,
        odds: { low: 60, high: 250 },
        xp: { caught: 15, missed: 15 },
        caughtLine: 'You catch the mouse.',
    },
];

// UNVERIFIED (MT-64), heard in no recording and on no film: poh_clockwork, poh_toy_fallover by Jagex's name for the sound alone.
/** poh_wind, poh_clockwork, poh_toy_fallover. */
const Sound = { WIND: 989, CLOCKWORK: 941, FALL_OVER: 988 };
/** poh_toy_soldier_fallover. */
const FALL_OVER = 3714;
const RUNS_FOR_TICKS = 75;
/** A doll or a mouse turns after one step in this many. */
const TURNS_ONE_IN = 8;
/** How long it lies where it stopped: as long as any dropped item. */
const LIES_FOR_TICKS = 300;

type Heading = readonly [dx: number, dy: number];
const STRAIGHT: Heading[] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
];
const EVERY_WAY: Heading[] = [...STRAIGHT, [1, 1], [1, -1], [-1, -1], [-1, 1]];

/** The toys that are out, and who let them go. */
const running = new WeakMap<Npc, Player>();

const anyOf = (headings: Heading[]): Heading => headings[randomBetween(0, headings.length - 1)];

const along = ({ x, y, level }: Position, [dx, dy]: Heading): Position => new Position(x + dx, y + dy, level);

const stepAlong = (npc: Npc, heading: Heading): boolean => {
    const to = along(npc.position, heading);
    if (!npc.pathfinding.canStep(npc.position, to)) {
        return false;
    }
    npc.walkingQueue.clear();
    npc.walkingQueue.valid = true;
    npc.walkingQueue.add(to.x, to.y);
    return true;
};

/** Runs a toy until it is caught, falls over or runs down, and leaves it unwound where it stopped. */
const letRun = async (owner: Player, toy: Toy): Promise<void> => {
    const { instance } = owner;
    const ways = toy.marches ? STRAIGHT : EVERY_WAY;
    let heading = anyOf(ways);
    // The NPCs have had their turn this tick, and the first step falls on it: the toy is put where that step takes it
    const from = owner.position.copy();
    const first = along(from, heading);
    let stepped = owner.pathfinding.canMoveTo(from, first);
    activeWorld.playLocationSound(from, instance.instanceId, Sound.CLOCKWORK);
    // Counted from the release: the spawn itself may take the rest of the tick
    let nextTick = schedule(1);
    const npc = await activeWorld.spawnNpc(toy.npc, stepped ? first : from, 'SOUTH', 0, instance, { respawn: false });
    running.set(npc, owner);
    const isOut = () => npc.exists && running.has(npc);

    for (let tick = 1; tick < RUNS_FOR_TICKS; tick++) {
        await nextTick;
        if (!isOut()) {
            return;
        }
        if (!stepped && toy.marches) {
            break;
        }
        if (!stepped || (!toy.marches && randomBetween(1, TURNS_ONE_IN) === 1)) {
            heading = anyOf(ways);
        }
        stepped = stepAlong(npc, heading);
        if (stepped && toy.ticksOnEveryStep) {
            // Heard from the tile it leaves
            npc.playSound(Sound.CLOCKWORK);
        }
        nextTick = schedule(1);
    }
    await nextTick;
    if (toy.marches && isOut()) {
        npc.playAnimation(FALL_OVER);
        npc.playSound(Sound.FALL_OVER);
        await schedule(1);
    }
    if (!isOut()) {
        return;
    }
    const stopped = npc.position.copy();
    running.delete(npc);
    npc.despawn();
    instance.spawnWorldItem(gameId(toy.unwound), stopped, { owner, expires: LIES_FOR_TICKS });
};

const wind =
    (toy: Toy): itemInteractionActionHandler =>
    ({ player, itemId, itemSlot }) => {
        if (!getItemFromContainer(itemId, itemSlot, player.inventory)) {
            return;
        }
        player.inventory.set(itemSlot, { itemId: gameId(toy.wound), amount: 1 });
        player.sendMessage(`You wind up the ${toy.name}.`);
        player.playSound(Sound.WIND);
    };

const release =
    (toy: Toy): itemInteractionActionHandler =>
    ({ player, itemId, itemSlot }) => {
        if (!getItemFromContainer(itemId, itemSlot, player.inventory)) {
            return;
        }
        player.inventory.remove(itemSlot);
        player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, null);
        void letRun(player, toy);
    };

const pickUp =
    (toy: Toy): npcInteractionActionHandler =>
    ({ player, npc }) => {
        if (running.get(npc) !== player) {
            return;
        }
        const caught = !toy.odds || statRandom(player.skills.getLevel('agility'), toy.odds.low, toy.odds.high);
        const xp = caught ? toy.xp.caught : toy.xp.missed;
        if (xp > 0) {
            player.skills.addExp('agility', xp);
        }
        if (!caught) {
            return;
        }
        running.delete(npc);
        npc.despawn();
        giveOrDrop(player, { itemId: gameId(toy.unwound), amount: 1 });
        if (toy.caughtLine) {
            player.sendMessage(toy.caughtLine);
        }
    };

const plugin: ContentPlugin = {
    pluginId: 'rs:wind_up_toys',
    hooks: TOYS.flatMap(toy => [
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: toy.unwound, options: 'wind', handler: wind(toy) },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: toy.wound, options: 'release', handler: release(toy) },
        { type: 'npc_interaction', npcs: toy.npc, options: 'pick-up', walkTo: true, handler: pickUp(toy) },
    ]),
};

export default plugin;
