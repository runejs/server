import { findItem, findObject } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { random as worldsRandom } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { combatStateOf } from '../../combat/core/combat-state';
import { turnOn } from '../../combat/core/turn-on';
import { takePrayerPoints } from '../../combat/prayer/prayers';
import { doorCloseOffset, swingDoor } from '../../objects/doors/walk-through-door';
import { walkOverTo } from '../../skills/agility/obstacles';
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
    rollDoorSpawn,
    rollDoors,
    rollFace,
    rollPuzzle,
    runVarp,
} from './barrows-run';

/**
 * The Barrows in the world: the run kept in the player's save and shown by the cache's two varps, digging into the
 * mounds, the brothers rising from their sarcophagi for the player alone, the hidden tunnel, its doors and puzzle,
 * the chest, the prayer the crypts drain and the shaking after looting. The brothers' fighting is combat's.
 */
export const data: BarrowsData = loadBarrowsData();

/** Where randomness comes from; a scene may make it predictable. */
let random: Random = worldsRandom;
export const useRandom = (source: Random): void => {
    random = source;
};

const SAVE_KEY = 'barrows';
const DIG_ANIMATION = 830;

// The sounds of the run, by Jagex name (cap3275: the dig at 30573/30806, the puzzle at 31026, a door at 31027, the
// chest at 31103)
const DIG_SOUND = 'rs:sound/digspade';
const DOOR_OPEN_SOUND = 'rs:sound/door_open';
const BARROWS_DOOR_OPEN_SOUND = 'rs:sound/barrows_door_open';
const DOOR_UNLOCK_SOUND = 'rs:sound/barrows_door_unlock';
const CHEST_OPEN_SOUND = 'rs:sound/coffin_open';

/** How far the camera shakes at random once the chest is looted (cap3275 31105: CAM_SHAKE type 0, random 5). */
const LOOT_SHAKE_JITTER = 5;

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

/**
 * How far from the player, at most, whatever is after them down there comes up: 798 of 809 brothers recorded in OSRS as a sarcophagus was
 * searched (495 of 505 of them up to revision 230), on every side, never on the player's own tile nor with anything between; and all 68
 * monsters out of a door.
 */
const COMES_WITHIN = 2;
/** Its first blow, however near it comes up: 1,316 of 1,414 recorded brothers in crypt and tunnel, 30 of 37 monsters out of a door. */
const STRIKES_AFTER = 3;
const MONSTER_WANDERS = 2;

const besideThem = ({ position: { x, y, level }, position, personalInstance }: Player): Position => {
    const free: Position[] = [];
    for (let dx = -COMES_WITHIN; dx <= COMES_WITHIN; dx++) {
        for (let dy = -COMES_WITHIN; dy <= COMES_WITHIN; dy++) {
            const at = new Position(x + dx, y + dy, level);
            if ((dx || dy) && canStandAt(personalInstance, at) && hasLineOfWalk(position, at, personalInstance)) {
                free.push(at);
            }
        }
    }
    return free[Math.floor(random() * free.length)] ?? position.copy();
};

/** Has something come up beside the player, for them alone, and go for them. */
const comesUp = async (player: Player, key: string, wanders = 0): Promise<Npc> => {
    const npc = await activeWorld.spawnNpc(key, besideThem(player), 'SOUTH', wanders, player.personalInstance, { respawn: false });
    combatStateOf(npc).nextAttackTick = npc.tickQueue.currentTick + STRIKES_AFTER;
    turnOn(npc, player);
    return npc;
};

const raise = async (player: Player, brother: Brother, words: string): Promise<void> => {
    const npc = await comesUp(player, data.brothers[brother].npc);
    risenOf(player).set(brother, npc);
    npc.overhead(words);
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
/** Players whose camera shakes since they looted the chest. */
const shaken = new WeakSet<Player>();

/** Shows a killed brother's face over the screen, which fades of itself (`barrows_chathead_fade`). */
const haunt = (player: Player): void => {
    const face = rollFace(data, runOf(player), inTunnels(player.position), random);
    if (!face) {
        return;
    }
    const { overlay, faces } = data;
    player.outgoingPackets.setItemOnWidget(overlay, face.child, gameId(face.item), faces.zoom);
    // The client starts an animation only where another was, and this one still stands at its unseen end
    player.outgoingPackets.playWidgetAnimation(overlay, face.child, -1);
    player.outgoingPackets.playWidgetAnimation(overlay, face.child, faces.animation);
};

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
            haunt(player);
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
    player.interfaceState.closeScreenOverlayWidget(data.overlay);
    player.outgoingPackets.setMinimapState(MinimapState.NORMAL);
    // The looting's shake stops when the player comes up, with a camera reset in the tick the minimap comes back: all 184
    // shakes in five OSRS recordings end so. The 435 client needs that packet too (CutsceneExitMessageHandler): the map's
    // rebuild clears just the cutscene camera (MovedStatics.java:3531), and the shake would follow them up
    if (shaken.delete(player)) {
        player.camera.reset();
    }
    putToRest(player);
};

const move = (player: Player, to: Tile): boolean => player.teleport(tile(to));

// --- The mounds and crypts ---

export const dig = async (player: Player): Promise<void> => {
    player.playAnimation(DIG_ANIMATION);
    player.playSound(DIG_SOUND);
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

/**
 * Up a crypt's stairs. Walked up to, the climb comes a tick after the last step, which is the engine's arrive delay
 * for any object (cap3275: the last step 30814, the teleport 30815).
 */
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
    // Searched, the sarcophagus holds nothing either way; a brother not yet laid to rest rises from it in the same tick
    // (cap3275 30577, 30636, 30700, 30765)
    player.sendMessage(data.messages.nothing);
    if (run.killed.includes(brother) || alive(risenOf(player).get(brother))) {
        return;
    }
    await raise(player, brother, data.messages.awake);
};

/** The ladder up from the tunnels leads back to the crypt that hid them. */
export const climbLadder = (player: Player): void => {
    move(player, data.brothers[runOf(player).tunnelCrypt].crypt);
};

// --- Deaths: a brother laid to rest, a tunnel monster counted ---

/** Every kill counts, a brother's as a monster's, with its combat level (OSRS 1694: Dharok, 115, and the count one up, all in one tick). */
const count = (run: BarrowsRun, npc: Npc): void => {
    run.killCount++;
    run.levelSum += npc.combatLevel ?? 0;
};

export const npcFell = (npc: Npc, killer: Player): void => {
    const run = runOf(killer);
    const brother = brotherOfNpc(npc.key);
    if (brother && risenOf(killer).get(brother) === npc) {
        risenOf(killer).delete(brother);
        if (!run.killed.includes(brother)) {
            run.killed.push(brother);
        }
        count(run, npc);
        showRun(killer);
        return;
    }
    // UNVERIFIED (MR-3): that the tunnels' monsters better the chest, as OSRS has it; our cache keeps the sum of their
    // levels (varbit 463), but the wiki of February 2007 says that only killing the brothers does
    if (!brother && inTunnels(npc.position)) {
        count(run, npc);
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

const puzzles = new WeakMap<Player, Puzzle>();

/** The puzzle a player has open, if any: for a scene that must answer it as a player who can see the shapes. */
export const puzzleOf = (player: Player): Puzzle | null => puzzles.get(player) ?? null;

const monstersIn = (player: Player, room: number): number =>
    activeWorld.npcList.filter(npc => npc && npc.instanceId === player.personalInstance.instanceId && inRoom(room, npc.position)).length;

/** A door opened may bring out a tunnel monster or a brother not yet laid to rest. */
const doorSpawn = async (player: Player, room: number): Promise<void> => {
    if (monstersIn(player, room) >= data.doorSpawns.roomLimit) {
        return;
    }
    const run = runOf(player);
    const out = rollDoorSpawn(data, random);
    if (out === 'brother') {
        const standing = BROTHERS.filter(brother => !run.killed.includes(brother) && !alive(risenOf(player).get(brother)));
        if (standing.length > 0) {
            const brother = standing[Math.floor(random() * standing.length)];
            await raise(player, brother, data.messages.robbed);
        }
    } else if (out) {
        await comesUp(player, out.npc, MONSTER_WANDERS);
    }
};

/**
 * A tunnel door's two leaves swing open for two ticks, an invisible wall standing in each doorway. The
 * doors of the first set (6716-6731) are right leaves and swing to the cache's inactive door 6713, those of the second
 * (6735-6750) left leaves and swing to 6732: OSRS's barrows_door_*_r and _l, which open to barrows_door_inactive_r and
 * _l (cap3275 31027: barrows_door_l_l 20711 and its partner 20692 swung to 20697 and 20678). A left leaf's partner
 * stands along the wall the way a double door's does, and the two turn opposite ways.
 */
const swingDoors = (player: Player, door: LandscapeObject): void => {
    const { first, last, secondFirst, secondLast } = data.tunnel.doorLocs;
    const left = door.objectId >= secondFirst && door.objectId <= secondLast;
    const right = door.objectId >= first && door.objectId <= last;
    if (!left && !right) {
        return;
    }
    const partnerId = left ? door.objectId - (secondFirst - first) : door.objectId + (secondFirst - first);
    const [cx, cy] = doorCloseOffset(door);
    const partnerAt = new Position(door.x + (left ? cx : -cx), door.y + (left ? cy : -cy), door.level);
    const { object: partner } = activeWorld.findObjectAtLocation(player, partnerId, partnerAt);
    const openLeaf = (leftLeaf: boolean) => (leftLeaf ? data.tunnel.openLeaves.left : data.tunnel.openLeaves.right);
    // The left leaf turns back a quarter and the right on a quarter
    const turn = (leftLeaf: boolean) => (door.orientation + (leftLeaf ? 3 : 1)) & 3;
    void swingDoor(player.instance, door, openLeaf(left), turn(left));
    if (partner) {
        void swingDoor(player.instance, partner, openLeaf(!left), turn(!left));
    }
};

/**
 * Through a door the run opens: its leaves swing open with the door's two sounds and the player walks through, a
 * step at walking pace whatever their run setting (cap3275 31027: the step with temporary move speed 1, the loc
 * changes and SYNTH 62 and 41 in one tick).
 */
const passDoor = async (player: Player, door: LandscapeObject, rooms: [number, number]): Promise<void> => {
    const to = acrossDoor(door, player.position);
    swingDoors(player, door);
    player.playSound(DOOR_OPEN_SOUND);
    player.playSound(BARROWS_DOOR_OPEN_SOUND);
    await walkOverTo(player, to);
    if (!online(player) || !player.position.equals(to)) {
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
        askPuzzle(player);
        return;
    }
    await passDoor(player, door, connection.rooms);
};

const askPuzzle = (player: Player): void => {
    const puzzle = rollPuzzle(data, random);
    puzzles.set(player, puzzle);
    player.sendMessage(data.messages.puzzleLocked);
    const { widget, sequence, answers } = data.puzzle;
    sequence.forEach((child, index) => player.outgoingPackets.updateWidgetModel1(widget, child, puzzle.sequence[index]));
    answers.forEach((child, index) => player.outgoingPackets.updateWidgetModel1(widget, child, puzzle.answers[index]));
    player.interfaceState.openWidget(widget, { slot: 'screen' });
    // Closed any other way (walking off, another screen), the puzzle is withdrawn: a new one is asked next time
    void player.interfaceState.widgetClosed('screen').then(() => {
        if (puzzles.get(player) === puzzle) {
            puzzles.delete(player);
        }
    });
};

/**
 * An answer to the puzzle: the right one unlocks the door, which the player then opens as any other (cap3275 31026:
 * the message and SYNTH 37 as the puzzle closes, the player where they stood; the door opened by their next click,
 * 31027); a wrong one moves the doors about.
 */
export const answerPuzzle = (player: Player, button: number): void => {
    const pending = puzzles.get(player);
    const place = data.puzzle.answers.indexOf(button);
    if (!pending || place === -1) {
        return;
    }
    puzzles.delete(player);
    player.interfaceState.closeAllSlots();
    const run = runOf(player);
    if (pending.answers[place] !== pending.right) {
        run.open = rollDoors(data, run.ladder, random);
        run.puzzleSolved = false;
        showRun(player);
        player.sendMessage(data.messages.puzzleWrong);
        return;
    }
    run.puzzleSolved = true;
    player.sendMessage(data.messages.puzzleSolved);
    player.playSound(DOOR_UNLOCK_SOUND);
};

// --- The chest ---

/**
 * The chest opened, with its sound: walked up to, a tick after the last step, the engine's arrive delay (cap3275: the
 * last step 31102, SYNTH 54 at 31103).
 */
export const openChest = async (player: Player): Promise<void> => {
    const run = runOf(player);
    run.chestOpen = true;
    showRun(player);
    player.playSound(CHEST_OPEN_SOUND);
    const brother = run.tunnelCrypt;
    if (!run.killed.includes(brother) && !alive(risenOf(player).get(brother))) {
        await raise(player, brother, data.messages.robbed);
    }
};

export const closeChest = (player: Player): void => {
    runOf(player).chestOpen = false;
    showRun(player);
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
        giveOrDrop(player, { itemId: item.gameId, amount: reward.amount });
    }
    showRun(player);
    // Looted (cap3275 31105): the jingle, the camera shaking at random by 5 east-west, and the kill-count overlay
    // closed. The collapse has no message or damage: the RS wiki of December 2006 names only it and the shake, and no
    // recording has either (NS-77).
    player.music.jingle(data.chest.jingle);
    player.camera.shake('x', LOOT_SHAKE_JITTER, 0, 0);
    shaken.add(player);
    player.interfaceState.closeScreenOverlayWidget(data.overlay);
};

/** A player who logs in down there is shown the run and drained as before. */
export const loggedIn = (player: Player): void => {
    showRun(player);
    if (underground(player.position)) {
        wentUnderground(player);
    }
};
