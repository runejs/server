import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import {
    type DoubleDoorLeaves,
    onDoorAxis,
    onTheirTurn,
    stepThrough,
    walkThroughDoor,
    walkThroughDoubleDoor,
} from '@plugins/objects/doors/walk-through-door';

/**
 * The guild's doors. They swing open for whoever goes through and shut behind them, as recorded: the front door (OSRS 1688 t61 to t66,
 * 2262 t861), the animation room's two leaves (3276 t1757), the target room's (2262 t899).
 *
 * The back door, from the kitchen, is a door like any other and leads to a yard with no way out of it.
 */
export const FRONT_DOOR = 'rs:object/15653';
export const TARGET_ROOM_DOOR = 'rs:object/15647';
export const DUMMY_ROOM_DOOR = 'rs:object/15650';
export const ANIMATION_ROOM_DOORS = ['rs:object/15641', 'rs:object/15644'];

/** What each swings open to: Jagex's warguild_door_inactive_front, _catapult and _dummy. */
const LEAVES: Record<number, number> = { 15653: 15655, 15647: 15649, 15650: 15652 };
const ANIMATION_ROOM_LEAVES: DoubleDoorLeaves = { left: 15641, right: 15644, leftOpen: 15643, rightOpen: 15646 };
const NEW_DOOR = 'rs:sound/new_door_open';
const BIG_WOODEN_DOOR = 'rs:sound/big_wooden_door_open';

/** Attack and Strength together (Jagex's manual, 2626; the news of 13 June 2006). That 99 in either will do is of later years. */
export const LEVELS_TOGETHER = 130;
export const isWarrior = ({ skills }: Player): boolean =>
    skills.getLevel('attack', true) + skills.getLevel('strength', true) >= LEVELS_TOGETHER;

/**
 * The refusal, word for word: film sB2oqPgruaM, 29 December 2006, 5:24.
 *
 * UNVERIFIED (WG-2): that it is a box without a speaker. The film's name line cannot be read; a sharper one would settle it.
 */
const REFUSAL =
    'You are not high enough level to enter the guild. Work on your combat skills some more. You need to have a combined attack and strength level of at least 130.';

export const goThroughDoor: objectInteractionActionHandler = async ({ player, object }) =>
    walkThroughDoor(player, object, LEAVES[object.objectId], onDoorAxis(player, object), { sound: NEW_DOOR });

export const goThroughFrontDoor: objectInteractionActionHandler = async details => {
    const outside = onDoorAxis(details.player, details.object);
    if (outside && !isWarrior(details.player)) {
        await dialogue([details.player], [text => REFUSAL]);
        return;
    }
    await goThroughDoor(details);
};

export const goThroughAnimationRoomDoors: objectInteractionActionHandler = async ({ player, object }) =>
    walkThroughDoubleDoor(player, object, ANIMATION_ROOM_LEAVES, onDoorAxis(player, object), BIG_WOODEN_DOOR);

/** The two heavy doors to the shot put and the store room, side by side; each swings by itself. */
export const NORTHERN_HEAVY_DOOR = 'rs:object/15658';
export const SOUTHERN_HEAVY_DOOR = 'rs:object/15660';
const HEAVY_LEAVES: Record<number, number> = { 15658: 15659, 15660: 15661 };
const PUSH = 2572;
const PUSH_SOUND = 'rs:sound/warguild_iron_door_push';
const IRON_DOOR = 'rs:sound/warguild_iron_door_open';
const TO_THE_PUSH = 2;
const TO_THE_STEP = 1;

/**
 * What a push is worth in Strength: the northern door nothing a quarter of the time, 1 another quarter, else 2 to 11; the southern 1 or
 * nothing.
 *
 * UNVERIFIED (WG-31): the OSRS wiki's count of a hundred pushes of each, but for the southern's 1, which is recorded. A recording of
 * somebody going to and fro would settle it.
 */
export const strengthOfAPush = (isNorthern: boolean): number => {
    const luck = randomBetween(1, 100);
    if (!isNorthern) {
        return luck <= 57 ? 1 : 0;
    }
    return luck <= 25 ? 0 : luck <= 50 ? 1 : randomBetween(2, 11);
};

/**
 * Pushed open and slipped through, as recorded (OSRS 1698, t3657 to t3662): onto the door's tile, the push two ticks later, and through on
 * the next.
 *
 * UNVERIFIED (WG-O4): that anybody may. OSRS asks for Strength 50; the RuneScape wiki of 25 October 2006 has no requirement for the rooms
 * behind them. A film of 2006-07 of somebody weaker would settle it.
 */
export const pushHeavyDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    const doorTile = new Position(object.x, object.y, object.level);
    await onTheirTurn(player);
    if (entering && !player.position.equals(doorTile)) {
        stepThrough(player, doorTile);
        await player.delayManager.scriptDelay(TO_THE_PUSH - 1);
    }
    player.playAnimation(PUSH);
    player.playSound(PUSH_SOUND);
    await player.delayManager.scriptDelay(TO_THE_STEP - 1);
    player.sendMessage('The door creaks slowly open - you rush through before it closes behind you.');
    player.skills.addExp('strength', strengthOfAPush(object.objectId === 15658));
    await walkThroughDoor(player, object, HEAVY_LEAVES[object.objectId], entering, { sound: IRON_DOOR });
};
