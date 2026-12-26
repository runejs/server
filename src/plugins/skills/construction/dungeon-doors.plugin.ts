import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { schedule } from '@engine/world/task';
import { swingDoubleDoor } from '@plugins/objects/doors/double-door.plugin';
import { DOOR_SWING_TICKS, doorOpenOffset, stepThrough } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { modeOf, pieceOn } from './dungeon';
import { type Home, homeOf } from './home';
import type { OwnedRoom } from './owned-house';
import { isInCage } from './pitfall';
import { type Piece, piecesOf } from './rooms';

/**
 * The doors of a house's dungeon and the door of an oubliette's cage. They are locked in challenge mode alone, "as it must be picklocked or forced open" (Jagex's
 * manual, article 2574, 2 November 2006); the house's owner opens the dungeon's all the same, but a cage holds them too. The words, gestures, sounds and ticks
 * are recorded (OSRS, rsprox 2873, 2877, 2881, 2885), and so is the experience of a pick; that Strength gets the same for a lock forced, and how often either
 * comes off, is on the OSRS wiki, whose odds are Jagex's own.
 *
 * UNVERIFIED (MF-163): what is said of a lock that does not give, and of one forced; poh_forcedoor for that; that a cage's lock is as hard as the door of its kind;
 * and what the cages between oak and bone give. A film of 2006-07 of a cage forced would settle the first two, more recordings of a guest in one the others.
 */
interface Lock {
    /** Of 256, at level 1 and at level 99. */
    byHand: [low: number, high: number];
    withLockpick: [low: number, high: number];
    xp: number;
}
const OAK: Lock = { byHand: [10, 250], withLockpick: [60, 250], xp: 10 };
const STEEL: Lock = { byHand: [5, 125], withLockpick: [55, 125], xp: 15 };
const MARBLE: Lock = { byHand: [2, 50], withLockpick: [52, 50], xp: 20 };
const LOCKS: Record<string, Lock> = {
    oak_door: OAK,
    steel_plated_door: STEEL,
    marble_door: MARBLE,
    oak_cage: OAK,
    oak_and_steel_cage: { ...STEEL, xp: 12.5 },
    steel_cage: STEEL,
    spiked_cage: { ...MARBLE, xp: 17.5 },
    bone_cage: MARBLE,
};
const LOCKPICK = 'rs:lockpick';

type Means = 'pick' | 'force';
interface Attempt {
    skill: 'thieving' | 'strength';
    /** human_picklock_cagedoor and human_force_cagedoor, and the same up to the waist in a pool. */
    gesture: number;
    wading: number;
    tries: string;
    opens: string;
    fails: string;
    sound: string;
}
const ATTEMPTS: Record<Means, Attempt> = {
    pick: {
        skill: 'thieving',
        gesture: 3692,
        wading: 3694,
        tries: 'You attempt to pick the lock...',
        opens: 'You pick the lock and the door opens.',
        fails: 'You fail to pick the lock.',
        sound: 'rs:sound/pick_lock',
    },
    force: {
        skill: 'strength',
        gesture: 3693,
        wading: 3695,
        tries: 'You attempt to force the lock...',
        opens: 'You force the lock and the door opens.',
        fails: 'You fail to force the lock.',
        sound: 'rs:sound/poh_forcedoor',
    },
};
const UNLOCK = 'rs:sound/unlock';
/** The client's cycles before a dungeon door's lock is heard to give; a cage's is heard twice instead. */
const LOCK_CLICKS = 5;
/** From the hand going to the lock to how it ends. */
const DOOR_TICKS = 1;
const CAGE_TICKS = 4;

/** Whether the lock gives. */
const gives = (player: Player, { byHand, withLockpick }: Lock, means: Means): boolean => {
    const [low, high] = means === 'pick' && player.inventory.has(LOCKPICK) ? withLockpick : byHand;
    return statRandom(player.skills.getLevel(ATTEMPTS[means].skill), low, high);
};

/** Tries a lock: whether it gave, the player being there still. */
const work = async (player: Player, lock: Lock, means: Means, ticks: number, wading = false): Promise<boolean> => {
    const { gesture, wading: inWater, tries, opens, fails, skill } = ATTEMPTS[means];
    const home = homeOf(player);
    player.sendMessage(tries);
    player.playAnimation(wading ? inWater : gesture);
    try {
        await player.delayManager.scriptDelay(ticks - 1);
    } catch {
        return false;
    }
    if (homeOf(player) !== home) {
        return false;
    }
    if (!gives(player, lock, means)) {
        player.sendMessage(fails);
        return false;
    }
    player.sendMessage(opens);
    player.skills.addExp(skill, lock.xp);
    return true;
};

const roomOf = (player: Player, object: LandscapeObject): { home: Home; room: OwnedRoom; piece: Piece } | undefined => {
    const home = homeOf(player);
    const room = home?.roomOf(object);
    const spot = home?.spotAt(object);
    const piece = room && spot && pieceOn(room, spot);
    return piece && !player.delayManager.isDelayed() ? { home: home!, room, piece } : undefined;
};

const open: objectInteractionActionHandler = details => {
    const { player, object } = details;
    const at = roomOf(player, object);
    if (!at) {
        return;
    }
    if (modeOf(at.home) && at.home.owner !== player) {
        player.sendMessage('The door is locked.');
        return;
    }
    return swingDoubleDoor(details);
};

const unlock =
    (means: Means): objectInteractionActionHandler =>
    async details => {
        const { player, object } = details;
        const at = roomOf(player, object);
        if (!at) {
            return;
        }
        if (!modeOf(at.home)) {
            player.sendMessage('The door is not locked.');
            return swingDoubleDoor(details);
        }
        if (await work(player, LOCKS[at.piece.key], means, DOOR_TICKS)) {
            player.playSound(ATTEMPTS[means].sound, 1, LOCK_CLICKS);
            player.playSound(UNLOCK);
            // Unless somebody else has had it open meanwhile
            if (at.home.spotAt(object) && at.home.standingOn(object)?.objectId === object.objectId) {
                await swingDoubleDoor(details);
            }
        }
    };

/** gate_open for bars of wood and steel, bone_door_open for those of bone. */
const CAGE_OPENS = 'rs:sound/gate_open';
const BONES_OPEN = 'rs:sound/bone_door_open';

/** The door of a cage swings, the player steps out through it, and it is shut again. */
const letOut = (player: Player, home: Home, door: LandscapeObject, { key }: Piece): void => {
    const [dx, dy] = doorOpenOffset(door);
    const leaf = { ...door, objectId: door.objectId + 1, x: door.x + dx, y: door.y + dy, orientation: (door.orientation + 1) & 3 };
    const { instance } = home;
    instance.despawnGameObject(door);
    instance.spawnGameObject(leaf);
    player.playSound(key === 'bone_cage' ? BONES_OPEN : CAGE_OPENS);
    stepThrough(player, new Position(leaf.x, leaf.y, leaf.level));
    void schedule(DOOR_SWING_TICKS).then(() => {
        instance.despawnGameObject(leaf);
        instance.spawnGameObject(door);
    });
};

const cageDoor =
    (means?: Means): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const at = roomOf(player, object);
        if (!at) {
            return;
        }
        const { home, room, piece } = at;
        if (!isInCage(home, room, player.position)) {
            player.sendMessage('Why do you want to go in there?');
            return;
        }
        if (!modeOf(home) || home.building) {
            if (means) {
                player.sendMessage(
                    home.owner === player ? `It's your door so you don't need to ${means} the lock.` : 'The door is not locked.',
                );
            }
            letOut(player, home, object, piece);
            return;
        }
        if (!means) {
            player.sendMessage('The door is locked.');
            return;
        }
        if (await work(player, LOCKS[piece.key], means, CAGE_TICKS, room.pieces.floor === 'tentacle_pool')) {
            player.playSound(UNLOCK);
            player.playSound(UNLOCK);
            letOut(player, home, object, piece);
        }
    };

const leaves = piecesOf('corridor', 'door_1').flatMap(({ objects }) => objects);
/** Of each cage, the piece of it that is its door. */
const cageDoors = piecesOf('oubliette', 'prison').map(({ objects: [, door] }) => door);
/** Each stands open as the object six after it. */
const openLeaves = leaves.map(leaf => `rs:object/${leaf + 6}`);
const on = (objectIds: (number | string)[], options: string, handler: objectInteractionActionHandler) => ({
    type: 'object_interaction' as const,
    objectIds,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:house_dungeon_doors',
    hooks: [
        on(leaves, 'open', open),
        on(leaves, 'pick-lock', unlock('pick')),
        on(leaves, 'force', unlock('force')),
        on(openLeaves, 'close', swingDoubleDoor),
        on(cageDoors, 'open', cageDoor()),
        on(cageDoors, 'pick-lock', cageDoor('pick')),
        on(cageDoors, 'force', cageDoor('force')),
    ],
} satisfies ContentPlugin;
