import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { stepThrough } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The balloons that the lever brings down: Lost City 377's partyroom.rs2, whose authors held it against the films Ve5UF8B3BMw (16 August
 * 2006) and 2Yy0SAxsWxk (21 July 2007). "For this you get 200 balloons dropped across the whole of the party room", says Party Pete.
 *
 * UNVERIFIED (PTY-1): four tries a tick, and how long a balloon lies there, are the script's; so is that the triple one (122) never falls,
 * though the cache has it whole. A film of a drop counted out would settle them.
 */
const BALLOONS = 200;
const TRIES_A_TICK = 4;
const LIES_FOR = standsFor(200);
/** Yellow, red, blue, green, purple, white and the double one. */
const KINDS = [115, 116, 117, 118, 119, 120, 121];
/** The triple one has its place in the row and its Burst all the same. */
export const PARTY_BALLOONS = [...KINDS, 122].map(id => `rs:object/${id}`);
/** Each burst one stands so many numbers on. */
const TO_BURST = 8;
const BURST_LIES_FOR = standsFor(6);
/**
 * UNVERIFIED (MT-77): that a balloon bursts without a sound, as in Lost City 377. The prison event's balloon animals, stamped on in the same way,
 * are heard in OSRS (2384, Jagex's "burst"). A film with sound of 2006-07 would settle it.
 */
const STAMPS = 794;
const CENTREPIECE = 10;

/** Its corners, the second not among them. */
const ROOM = { from: { x: 2729, y: 3460 }, to: { x: 2746, y: 3476 } };
/** What the map has for a tile under a roof. */
const ROOFED = 0x4;

const isInRoom = ({ x, y }: Position): boolean => x >= ROOM.from.x && x < ROOM.to.x && y >= ROOM.from.y && y < ROOM.to.y;

const isFree = (instance: WorldInstance, at: Position): boolean =>
    ((activeWorld.chunkManager.getTile(at)?.settings ?? 0) & ROOFED) !== 0 &&
    canStandAt(instance, at) &&
    !instance.getTileModifications(at).mods.spawnedObjects.some(({ type }) => type === CENTREPIECE);

const comesDown = async (instance: WorldInstance, balloon: LandscapeObject): Promise<void> => {
    instance.spawnGameObject(balloon);
    await activeWorld.ticks(LIES_FOR);
    if (isThere(instance, balloon)) {
        instance.despawnGameObject(balloon);
    }
};

/** This very one, not another of its colour that has come down there since. */
const isThere = (instance: WorldInstance, balloon: LandscapeObject): boolean =>
    instance.getTileModifications(new Position(balloon.x, balloon.y, balloon.level)).mods.spawnedObjects.includes(balloon);

/** One of any colour onto a tile under a roof, here or at another party: false when the tile isn't free, and none comes. */
export const balloonComesDown = (instance: WorldInstance, at: Position): boolean => {
    if (!isFree(instance, at)) {
        return false;
    }
    const { x, y, level } = at;
    const objectId = KINDS[randomBetween(0, KINDS.length - 1)];
    void comesDown(instance, { objectId, x, y, level, type: CENTREPIECE, orientation: randomBetween(0, 3) });
    return true;
};

/** All of them, a few each tick, on free tiles under the room's roof. */
export const dropBalloons = async (instance: WorldInstance): Promise<void> => {
    for (let down = 0; down < BALLOONS; await activeWorld.ticks(1)) {
        for (let tries = 0; tries < TRIES_A_TICK; tries++) {
            const at = new Position(randomBetween(ROOM.from.x, ROOM.to.x - 1), randomBetween(ROOM.from.y, ROOM.to.y - 1), 0);
            if (balloonComesDown(instance, at)) {
                down++;
            }
        }
    }
};

/** What a balloon burst in the Party Room gives whoever burst it, if anything: whether it gave. One of any other party has nothing in it. */
export type Gives = (player: Player, at: Position) => boolean;

/** Onto it, a stamp, and it is gone. */
export const burstsBalloon =
    (gives: Gives): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const { instance } = player;
        const at = new Position(object.x, object.y, object.level);
        const there = (): LandscapeObject | undefined =>
            instance
                .getTileModifications(at)
                .mods.spawnedObjects.find(({ objectId, type }) => objectId === object.objectId && type === object.type);
        stepThrough(player, at);
        await player.delayManager.scriptDelay(0);
        player.playAnimation(STAMPS);
        await player.delayManager.scriptDelay(0);
        const balloon = there();
        if (!balloon) {
            // Somebody else was sooner
            return;
        }
        const burst = { ...balloon, objectId: balloon.objectId + TO_BURST };
        instance.despawnGameObject(balloon);
        instance.spawnGameObject(burst);
        const lies = isInRoom(at) && gives(player, at) ? BURST_LIES_FOR : 1;
        await activeWorld.ticks(lies);
        instance.despawnGameObject(burst);
    };
