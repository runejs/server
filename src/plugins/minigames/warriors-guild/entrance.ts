import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type DoubleDoorLeaves, onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';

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
