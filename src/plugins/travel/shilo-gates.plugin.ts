import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { breakRum } from '@plugins/items/teleports/crossing';
import { DOOR_SWING_TICKS, INVISIBLE_WALL } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { SHILO_VILLAGE_QUEST, shiloIsOverrun } from './shilo-village';

/**
 * The way into Shilo Village on foot, from the east: a broken cart to clamber over, a metal gate and a wooden one, as Lost
 * City 377's quest_zombiequeen.rs2 has them once the quest is done. While the village is overrun the wooden gate stays shut
 * and the metal one asks for a better reason; the zombies who drag a player through it, and the green mist, are the quest's.
 */
const CART = { x: 2877, y: 2951 };
const CART_SIZE = 3;

type Leaf = Pick<LandscapeObject, 'objectId' | 'x' | 'y' | 'orientation'>;

/** A pair of gates: the shut leaves, and where the open ones stand. */
interface Gate {
    shut: Leaf[];
    open: Leaf[];
    sound: string;
}

const METAL: Gate = {
    shut: [
        { objectId: 2259, x: 2875, y: 2952, orientation: 0 },
        { objectId: 2260, x: 2875, y: 2953, orientation: 0 },
    ],
    open: [
        { objectId: 1562, x: 2874, y: 2952, orientation: 3 },
        { objectId: 1563, x: 2874, y: 2953, orientation: 1 },
    ],
    sound: 'rs:sound/grate_open',
};
const WOODEN: Gate = {
    shut: [
        { objectId: 2262, x: 2867, y: 2952, orientation: 2 },
        { objectId: 2261, x: 2867, y: 2953, orientation: 2 },
    ],
    open: [
        { objectId: 2263, x: 2868, y: 2953, orientation: 1 },
        { objectId: 2264, x: 2869, y: 2953, orientation: 1 },
    ],
    sound: 'rs:sound/door_open',
};

const placed = (leaf: Leaf): LandscapeObject => ({ ...leaf, level: 0, type: 0 });

/** Which gates stand open, by instance, so that a second player does not open one again. */
const standingOpen = new WeakMap<WorldInstance, Set<Gate>>();

const swing = async (instance: WorldInstance, gate: Gate): Promise<void> => {
    const { shut, open } = gate;
    const others = standingOpen.get(instance) ?? new Set<Gate>();
    if (others.has(gate)) {
        return;
    }
    standingOpen.set(instance, others.add(gate));
    const walls = shut.map(leaf => placed({ ...leaf, objectId: INVISIBLE_WALL }));
    shut.forEach(leaf => instance.hideGameObject(placed(leaf)));
    walls.forEach(wall => instance.spawnGameObject(wall));
    open.forEach(leaf => instance.spawnGameObject(placed(leaf)));
    await schedule(DOOR_SWING_TICKS);
    open.forEach(leaf => instance.despawnGameObject(placed(leaf)));
    // The walls first: on the gate's own tiles, removing them after would remove the gate too
    walls.forEach(wall => instance.despawnGameObject(wall));
    shut.forEach(leaf => instance.showGameObject(placed(leaf)));
    others.delete(gate);
};

const goThrough = (player: Player, gate: Gate, to: Position, message: string): void => {
    player.sendMessage(message);
    player.playSound(gate.sound);
    // Not a teleport: that reloads the map, and what changes on it in the same tick lands a chunk off in the client
    player.jumpTo(to);
    void swing(player.instance, gate);
};

/** Shut on the west of its tiles: the village side is west of them. */
const metalGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.position.x < object.x) {
        goThrough(player, METAL, new Position(object.x, object.y, 0), `You open the gates and make your way back out of the village.`);
        return;
    }
    if (shiloIsOverrun(player)) {
        player.sendMessage(`The gate feels very cold to your touch!`);
        return;
    }
    goThrough(player, METAL, new Position(object.x - 1, object.y, 0), `You open the gates and make your way through into the village.`);
};

/** Shut on the east of its tiles. */
const woodenGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (shiloIsOverrun(player)) {
        player.sendMessage(`The gate won't open.`);
        return;
    }
    if (player.position.x > object.x) {
        goThrough(player, WOODEN, new Position(object.x, object.y, 0), `You make your way into Shilo Village.`);
        return;
    }
    if (player.position.y !== object.y) {
        player.jumpTo(new Position(player.position.x, object.y, 0));
        try {
            await player.delayManager.scriptDelay(0);
        } catch {
            return;
        }
    }
    goThrough(player, WOODEN, new Position(object.x + 1, object.y, 0), `You make your way out of Shilo Village.`);
};

const lookAtCart = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => `You see a broken cart has been placed here.\nYou suspect it's intended to keep people out.`]);
};

/**
 * Over the cart, as on film (videos TwihE8LB6FE, 2 July 2006, at 1:11, and mxX7rB1PnEM, 20 May 2007, at 0:51): two lines
 * together, and the third as the player lands.
 *
 * UNVERIFIED (MF-72): that they land a tick later. It is 0.6 seconds in one film and 1.2 in the other. A third would settle it.
 *
 * Karamjan rum does not come along: whoever tries to climb over drops it, and it is gone (the OSRS wiki's Karamjan rum).
 *
 * UNVERIFIED (MT-30): the line is the teleports'; the wiki has none for the cart, nor says when the rule came or whether it
 * goes for the way out too. A recording of the climb with rum in the pack would settle all three.
 */
const jump = async (player: Player, x: number): Promise<void> => {
    breakRum(player);
    player.sendMessage(`You climb up onto the cart.`);
    player.sendMessage(`You nimbly jump from one side of the cart...`);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.sendMessage(`...to the other and climb down again.`);
    player.jumpTo(new Position(x, CART.y + 1, 0));
};

const climbCart = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.position.x <= CART.x) {
        await jump(player, CART.x + CART_SIZE);
        return;
    }
    let climbs = false;
    let thinksBetter = false;
    await dialogue(
        [player],
        [
            // The warning is the quest's, for as long as there is something to be warned of
            ...(findQuest(SHILO_VILLAGE_QUEST)
                ? [
                      text =>
                          `You approach the cart and see undead creatures gathering by the village gates. There is a note attached to the cart. The note says,\n<col=ff0000>:: Danger :: Deadly green mist DO NOT ENTER IF YOU VALUE YOUR LIFE!</col>`,
                  ]
                : []),
            text => `It looks as if you can climb across the cart. Would you like to try?`,
            options => [
                `Yes, I am very nimble and agile!`,
                [execute(() => (climbs = true))],
                `No, I am happy where I am thanks!`,
                [execute(() => (thinksBetter = true))],
            ],
        ],
    );
    if (climbs) {
        await jump(player, CART.x - 1);
    } else if (thinksBetter) {
        player.sendMessage(`You think better of clambering over the cart, you might get dirty.`);
        try {
            await player.delayManager.scriptDelay(2);
        } catch {
            return;
        }
        player.forceChat(`I'd probably have just scraped my knees up as well.`);
    }
};

export default {
    pluginId: 'rs:shilo_gates',
    hooks: [
        { type: 'object_interaction', objectIds: ['rs:object/2259', 'rs:object/2260'], options: 'open', walkTo: true, handler: metalGate },
        { type: 'object_interaction', objectIds: ['rs:object/2261', 'rs:object/2262'], options: 'open', walkTo: true, handler: woodenGate },
        { type: 'object_interaction', objectIds: 'rs:object/2216', options: 'look-at', walkTo: true, handler: lookAtCart },
        { type: 'object_interaction', objectIds: 'rs:object/2216', options: 'search', walkTo: true, handler: climbCart },
    ],
};
