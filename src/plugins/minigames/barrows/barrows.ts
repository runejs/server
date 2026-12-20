import { findItem, findObject } from '@engine/config/config-handler';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { dealDamage } from '../../combat/core/hits';
import { turnOn } from '../../combat/core/turn-on';
import { takePrayerPoints } from '../../combat/prayer/prayers';
import {
    BROTHERS,
    type BarrowsData,
    type BarrowsRun,
    type Brother,
    type Puzzle,
    type Random,
    type Tile,
    inBox,
    isRun,
    killsVarp,
    loadBarrowsData,
    newRun,
    prayerDrain,
    rollChest,
    rollDoors,
    rollPuzzle,
    runVarp,
} from './barrows-run';

/**
 * The Barrows in the world: the run kept in the player's save and shown by the cache's two varps, digging into the
 * mounds, the brothers rising from their sarcophagi for the player alone, the hidden tunnel, its doors and puzzle,
 * the chest, the prayer the crypts drain and the collapse after looting. The brothers' fighting is combat's.
 */
export const data: BarrowsData = loadBarrowsData();

/** Where randomness comes from; a scene may make it predictable. */
let random: Random = Math.random;
export const useRandom = (source: Random): void => {
    random = source;
};

const SAVE_KEY = 'barrows';
const DIG_ANIMATION = 830;

const tile = (at: Tile): Position => new Position(at.x, at.y, at.level);

/** The player's run, begun if they have none. */
export const runOf = (player: Player): BarrowsRun => {
    const saved = player.savedMetadata[SAVE_KEY];
    if (isRun(saved)) {
        return saved;
    }
    const run = newRun(data, random);
    player.savedMetadata[SAVE_KEY] = run;
    return run;
};

/** Shows the run to the client. */
export const showRun = (player: Player): void => {
    const run = runOf(player);
    player.outgoingPackets.updateClientConfig(data.varps.run, runVarp(data, run));
    player.outgoingPackets.updateClientConfig(data.varps.kills, killsVarp(data, run));
};

const startNewRun = (player: Player): BarrowsRun => {
    const run = newRun(data, random);
    player.savedMetadata[SAVE_KEY] = run;
    showRun(player);
    return run;
};

/** Whether a position is in the crypts (level 3) or the tunnels (level 0). */
export const inCrypts = (position: Position): boolean =>
    inBox(data.region, position.x, position.y) && position.level === data.region.cryptLevel;
export const inTunnels = (position: Position): boolean =>
    inBox(data.region, position.x, position.y) && position.level === data.region.tunnelLevel;
export const underground = (position: Position): boolean => inCrypts(position) || inTunnels(position);

const online = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/** The brothers risen for each player, by brother. */
const risen = new WeakMap<Player, Map<Brother, Npc>>();

const risenOf = (player: Player): Map<Brother, Npc> => {
    let brothers = risen.get(player);
    if (!brothers) {
        brothers = new Map();
        risen.set(player, brothers);
    }
    return brothers;
};

const alive = (npc: Npc | undefined): npc is Npc => Boolean(npc && activeWorld.npcList.includes(npc));

const brotherOfNpc = (key: string): Brother | null => BROTHERS.find(brother => data.brothers[brother].npc === key) ?? null;

/** Raises a brother for the player alone, who is attacked at once. */
const raise = async (player: Player, brother: Brother, at: Tile, words: string): Promise<void> => {
    const npc = await activeWorld.spawnNpc(data.brothers[brother].npc, tile(at), 'SOUTH', 0, player.personalInstance, { respawn: false });
    risenOf(player).set(brother, npc);
    npc.overhead(words);
    turnOn(npc, player);
};

/** The brothers still standing go back to their rest when the player leaves them. */
const putToRest = (player: Player): void => {
    for (const [brother, npc] of risenOf(player)) {
        if (alive(npc)) {
            npc.despawn();
        }
        risenOf(player).delete(brother);
    }
};

// --- Being underground: the overlay, the minimap and the prayer drain ---

const draining = new WeakSet<Player>();
const collapsing = new WeakSet<Player>();

/** The crypts and tunnels drain prayer while the player is down there; one timer however they move between them. */
const drain = async (player: Player): Promise<void> => {
    if (draining.has(player)) {
        return;
    }
    draining.add(player);
    try {
        for (;;) {
            await activeWorld.ticks(data.prayerDrain.intervalTicks);
            if (!online(player) || !underground(player.position)) {
                return;
            }
            takePrayerPoints(player, prayerDrain(data, runOf(player)));
        }
    } finally {
        draining.delete(player);
    }
};

export const wentUnderground = (player: Player): void => {
    player.interfaceState.openScreenOverlayWidget(data.overlay);
    player.outgoingPackets.setMinimapState(MinimapState.BLACK);
    showRun(player);
    void drain(player);
};

export const cameUp = (player: Player): void => {
    player.interfaceState.closeScreenOverlayWidget();
    player.outgoingPackets.setMinimapState(MinimapState.NORMAL);
    putToRest(player);
};

const move = (player: Player, to: Tile): boolean => player.teleport(tile(to));

// --- The mounds and crypts ---

export const dig = async (player: Player): Promise<void> => {
    player.playAnimation(DIG_ANIMATION);
    const at = player.position;
    const brother = at.level === 0 ? BROTHERS.find(candidate => inBox(data.brothers[candidate].mound, at.x, at.y)) : undefined;
    if (!brother) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (runOf(player).looted) {
        startNewRun(player);
    }
    player.sendMessage(data.messages.dig);
    await activeWorld.ticks(1);
    if (online(player)) {
        move(player, data.brothers[brother].crypt);
    }
};

const brotherOfStairs = (objectId: number): Brother | undefined => BROTHERS.find(brother => data.brothers[brother].stairs === objectId);
const brotherOfSarcophagus = (objectId: number): Brother | undefined =>
    BROTHERS.find(brother => data.brothers[brother].sarcophagus === objectId);

export const climbStairs = (player: Player, objectId: number): void => {
    const brother = brotherOfStairs(objectId);
    if (!brother) {
        return;
    }
    if (alive(risenOf(player).get(brother))) {
        player.sendMessage(data.messages.later);
    }
    move(player, data.brothers[brother].surface);
};

export const searchSarcophagus = async (player: Player, objectId: number): Promise<void> => {
    const brother = brotherOfSarcophagus(objectId);
    if (!brother) {
        return;
    }
    const run = runOf(player);
    if (run.tunnelCrypt === brother) {
        const ladder = data.tunnel.ladders[run.ladder];
        await dialogue(
            [player],
            [
                text => data.messages.tunnelQuestion,
                options => [data.messages.tunnelYes, [execute(() => move(player, ladder.landing))], data.messages.tunnelNo, []],
            ],
        );
        return;
    }
    if (run.killed.includes(brother) || alive(risenOf(player).get(brother))) {
        player.sendMessage(data.messages.nothing);
        return;
    }
    await raise(player, brother, data.brothers[brother].spawn, data.messages.awake);
};

/** The ladder up from the tunnels leads back to the crypt that hid them. */
export const climbLadder = (player: Player): void => {
    move(player, data.brothers[runOf(player).tunnelCrypt].crypt);
};

// --- Deaths: a brother laid to rest, a tunnel monster counted ---

export const npcDied = (npc: Npc, killer: Player): void => {
    const run = runOf(killer);
    const brother = brotherOfNpc(npc.key);
    if (brother && risenOf(killer).get(brother) === npc) {
        risenOf(killer).delete(brother);
        if (!run.killed.includes(brother)) {
            run.killed.push(brother);
        }
        showRun(killer);
        return;
    }
    if (!brother && inTunnels(npc.position)) {
        run.killCount++;
        run.levelSum += npc.combatLevel ?? 0;
        showRun(killer);
    }
};

// --- The tunnel doors and their puzzle ---

const connectionOfDoor = (objectId: number) => {
    const varbit = findObject(objectId)?.varbitId ?? -1;
    return data.tunnel.connections[varbit - data.tunnel.firstDoorVarbit] ?? null;
};

const roomCentre = (room: number) => data.tunnel.rooms[room];

const inRoom = (room: number, position: Position): boolean => {
    const centre = roomCentre(room);
    const half = data.tunnel.roomHalfWidth;
    return Math.abs(position.x - centre.x) <= half && Math.abs(position.y - centre.y) <= half;
};

/** The tile on the other side of a door from the player: a wall door stands on one edge of its tile. */
export const acrossDoor = (door: LandscapeObject, from: Position): Position => {
    const offsets = [
        [-1, 0],
        [0, 1],
        [1, 0],
        [0, -1],
    ];
    const [dx, dy] = offsets[door.orientation % 4];
    if (from.x === door.x && from.y === door.y) {
        return new Position(door.x + dx, door.y + dy, door.level);
    }
    return new Position(door.x, door.y, door.level);
};

/** The room a door leads into from where the player stands, for the door's connection. */
const roomBeyond = (rooms: [number, number], door: LandscapeObject): number => {
    const distance = (room: number) => Math.abs(roomCentre(room).x - door.x) + Math.abs(roomCentre(room).y - door.y);
    return distance(rooms[0]) <= distance(rooms[1]) ? rooms[0] : rooms[1];
};

interface PendingPuzzle {
    puzzle: Puzzle;
    door: LandscapeObject;
}

const puzzles = new WeakMap<Player, PendingPuzzle>();

/** The puzzle a player has open, if any: for a scene that must answer it as a player who can see the shapes. */
export const puzzleOf = (player: Player): Puzzle | null => puzzles.get(player)?.puzzle ?? null;

const monstersIn = (player: Player, room: number): number =>
    activeWorld.npcList.filter(npc => npc && npc.instanceId === player.personalInstance.instanceId && inRoom(room, npc.position)).length;

/** A door opened may bring out a tunnel monster or a brother not yet laid to rest. */
const doorSpawn = async (player: Player, room: number): Promise<void> => {
    const spawns = data.doorSpawns;
    if (monstersIn(player, room) >= spawns.roomLimit) {
        return;
    }
    const run = runOf(player);
    let roll = Math.floor(random() * spawns.outOf);
    if (roll < spawns.brother) {
        const standing = BROTHERS.filter(brother => !run.killed.includes(brother) && !alive(risenOf(player).get(brother)));
        if (standing.length > 0) {
            const brother = standing[Math.floor(random() * standing.length)];
            const at = player.position;
            await raise(player, brother, { x: at.x, y: at.y, level: at.level }, data.messages.robbed);
        }
        return;
    }
    roll -= spawns.brother;
    for (const entry of spawns.npcs) {
        if (roll < entry.weight) {
            const npc = await activeWorld.spawnNpc(entry.npc, player.position.clone(), 'SOUTH', 2, player.personalInstance, {
                respawn: false,
            });
            turnOn(npc, player);
            return;
        }
        roll -= entry.weight;
    }
};

const passDoor = async (player: Player, door: LandscapeObject, rooms: [number, number]): Promise<void> => {
    const to = acrossDoor(door, player.position);
    if (!player.teleport(to)) {
        return;
    }
    await doorSpawn(player, roomBeyond(rooms, door));
};

export const openDoor = async (player: Player, door: LandscapeObject): Promise<void> => {
    const connection = connectionOfDoor(door.objectId);
    if (!connection) {
        logger.warn(`[barrows] door ${door.objectId} at ${door.x},${door.y} has no connection`);
        return;
    }
    const run = runOf(player);
    if (!run.open.includes(connection.name)) {
        return;
    }
    const intoChestRoom = connection.rooms.includes(data.tunnel.chestRoom) && !inRoom(data.tunnel.chestRoom, player.position);
    if (intoChestRoom && !run.puzzleSolved && roomBeyond(connection.rooms, door) === data.tunnel.chestRoom) {
        askPuzzle(player, door);
        return;
    }
    await passDoor(player, door, connection.rooms);
};

const askPuzzle = (player: Player, door: LandscapeObject): void => {
    const puzzle = rollPuzzle(data, random);
    puzzles.set(player, { puzzle, door });
    player.sendMessage(data.messages.puzzleLocked);
    const { widget, sequence, answers } = data.puzzle;
    sequence.forEach((child, index) => player.outgoingPackets.updateWidgetModel1(widget, child, puzzle.sequence[index]));
    answers.forEach((child, index) => player.outgoingPackets.updateWidgetModel1(widget, child, puzzle.answers[index]));
    player.interfaceState.openWidget(widget, { slot: 'screen' });
    // Closed any other way (walking off, another screen), the puzzle is withdrawn: a new one is asked next time
    void player.interfaceState.widgetClosed('screen').then(() => {
        if (puzzles.get(player)?.puzzle === puzzle) {
            puzzles.delete(player);
        }
    });
};

/** An answer to the puzzle: the right one opens the way; a wrong one moves the doors about. */
export const answerPuzzle = async (player: Player, button: number): Promise<void> => {
    const pending = puzzles.get(player);
    const place = data.puzzle.answers.indexOf(button);
    if (!pending || place === -1) {
        return;
    }
    puzzles.delete(player);
    player.interfaceState.closeAllSlots();
    const run = runOf(player);
    if (pending.puzzle.answers[place] !== pending.puzzle.right) {
        run.open = rollDoors(data, run.ladder, random);
        run.puzzleSolved = false;
        showRun(player);
        player.sendMessage(data.messages.puzzleWrong);
        return;
    }
    run.puzzleSolved = true;
    player.sendMessage(data.messages.puzzleSolved);
    const connection = connectionOfDoor(pending.door.objectId);
    if (connection) {
        await passDoor(player, pending.door, connection.rooms);
    }
};

// --- The chest and the collapse ---

export const openChest = async (player: Player): Promise<void> => {
    const run = runOf(player);
    run.chestOpen = true;
    showRun(player);
    const brother = run.tunnelCrypt;
    if (!run.killed.includes(brother) && !alive(risenOf(player).get(brother))) {
        await raise(player, brother, data.tunnel.hiddenBrotherSpawn, data.messages.robbed);
    }
};

export const closeChest = (player: Player): void => {
    runOf(player).chestOpen = false;
    showRun(player);
};

/** Falling rocks hurt the player until they leave the tunnels. */
const collapse = async (player: Player): Promise<void> => {
    if (collapsing.has(player)) {
        return;
    }
    collapsing.add(player);
    const { everyTicks, minDamage, maxDamage } = data.collapse;
    try {
        for (;;) {
            await activeWorld.ticks(everyTicks);
            if (!online(player) || !inTunnels(player.position)) {
                return;
            }
            dealDamage(player, { damage: minDamage + Math.floor(random() * (maxDamage - minDamage + 1)) });
            player.outgoingPackets.shakeCamera(0, 0, 5, 4);
        }
    } finally {
        collapsing.delete(player);
    }
};

export const searchChest = (player: Player): void => {
    const run = runOf(player);
    if (run.looted) {
        player.sendMessage(data.messages.nothing);
        return;
    }
    run.looted = true;
    const rewards = rollChest(data, run, brother => data.brothers[brother].items, random);
    for (const reward of rewards) {
        const item = findItem(reward.item);
        if (!item) {
            logger.warn(`[barrows] the chest named ${reward.item}, which is no item`);
            continue;
        }
        const given = { itemId: item.gameId, amount: reward.amount };
        if (!player.inventory.add(given)) {
            player.instance.spawnWorldItem(given, player.position, { owner: player, expires: 300 });
        }
    }
    showRun(player);
    player.music.jingle(data.chest.jingle);
    player.outgoingPackets.shakeCamera(0, 0, 5, 4);
    player.sendMessage(data.messages.collapse);
    void collapse(player);
};

/** A player who logs in down there is shown the run and drained as before. */
export const loggedIn = (player: Player): void => {
    showRun(player);
    if (underground(player.position)) {
        wentUnderground(player);
    }
};
