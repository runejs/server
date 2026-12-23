import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { doorOpenOffset, onDoorAxis, stepThrough, swingDoor, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { action as climbLadder } from '@plugins/objects/ladders/ladder.plugin';
import { BLACK_KNIGHT, npcsNear } from './stages';

/**
 * The fortress's own locs from 2004scape's quest_blackknight.rs2 that are not the guards': the front doors that never
 * open, the sturdy door into the knights' hall upstairs, the two walls that push aside into secret passages, and the
 * ladder down into the Black Knights' meeting. The Black Knights set on a player at the door out of their hall and at
 * the foot of that ladder (~black_knights_aggro).
 */

/**
 * The swung leaf of the fortress's sturdy doors: 2340, the 435 cache's door with their model and colours and no option
 * (2004scape's inacbkfortressdoor). 2004scape swings poordoor (1535) and desertdoor_inactive (1532), which the 435 cache
 * draws as other doors.
 */
// UNVERIFIED (CQ-8): how the open door looks. 2004scape's two open doors are other doors in the 435.
export const FORTRESS_DOOR_LEAF = 2340;
/**
 * The pushed wall, swung aside: 14543, the 435 cache's fortress wall with no option. 2004scape's inactivesecretdoor2
 * (1588) is a mossy brick wall in the 435 cache, unlike the fortress's.
 */
// UNVERIFIED (CQ-23): how the pushed wall looks: the fortress's own wall. 2004scape's 1588 is a mossy one in the 435.
const SECRET_WALL_LEAF = 14543;
/** The stone grinding aside: 2004scape's ~open_and_close_door2 plays coffin_open for this wall. */
const WALL_PUSHED_SOUND = 'rs:sound/coffin_open';
/** A player not yet on the wall's tile is put on it and held there p_delay(1), two ticks, before going through. */
const ONTO_WALL_TICKS = 2;
/** How far from where it looks 2004scape's ~black_knights_aggro finds the knights (npc_find and npc_findall, 5). */
const AGGRO_REACH = 5;
/** Where the Black Knights hold their meeting, 2004scape's 0_47_54_17_59. */
export const THE_MEETING = new Position(3025, 3515, 0);

/**
 * 2004scape's ~black_knights_aggro: the knight nearest `shoutFrom` shouts, and every knight near `attackFrom` that is
 * not fighting the player already attacks them. The shout is the rework's (the OSRS transcript and 2009scape's guard).
 */
export const knightsAttack = (player: Player, shoutFrom: Position, attackFrom: Position): void => {
    const [shouter] = npcsNear(player, BLACK_KNIGHT, shoutFrom, AGGRO_REACH);
    shouter?.say('Die, intruder!');
    for (const knight of npcsNear(player, BLACK_KNIGHT, attackFrom, AGGRO_REACH)) {
        if (combatStateOf(knight).target !== player) {
            turnOn(knight, player);
        }
    }
};

/** inaclefayeunopenabledoorl and -r: the fortress's large front doors. */
export const frontDoor: objectInteractionActionHandler = ({ player }) => player.sendMessage(`You can't open this door.`);

/**
 * bkfortressdoor3, the sturdy door out of the knights' hall upstairs (2339). It stands outside the hall and closes its
 * east edge; the knights guarding the ladder down to the grill set on a player who comes out of the hall.
 */
export const openHallDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const outside = onDoorAxis(player, object);
    if (!outside) {
        knightsAttack(player, player.position, player.position);
    }
    await walkThroughDoor(player, object, FORTRESS_DOOR_LEAF, outside);
};

/**
 * bksecretdoor (2341): 2004scape's ~open_and_close_door2, a door that plays its sound first. A player on the wall's
 * own side of the edge is put on its tile and goes through; one across it steps onto the wall's tile.
 */
export const pushWall: objectInteractionActionHandler = async ({ player, object }) => {
    player.sendMessage('You push against the wall. You find a secret passage.');
    player.playSound(WALL_PUSHED_SOUND);
    const wallTile = new Position(object.x, object.y, object.level);
    let destination = wallTile;
    if (onDoorAxis(player, object)) {
        if (!player.position.equals(wallTile)) {
            stepThrough(player, wallTile);
            await player.delayManager.applyDelay(ONTO_WALL_TICKS);
        }
        const [dx, dy] = doorOpenOffset(object);
        destination = new Position(object.x + dx, object.y + dy, object.level);
    }
    stepThrough(player, destination);
    void swingDoor(player.instance, object, SECRET_WALL_LEAF);
};

/**
 * The ladder down from the passage above into the Black Knights' meeting (17160, 2004scape's loc_1749 at
 * 1_47_54_14_62): a straight climb, and the knights in the meeting set on the player at its foot.
 */
export const climbDownIntoMeeting: objectInteractionActionHandler = async details => {
    await climbLadder(details);
    knightsAttack(details.player, details.player.position, THE_MEETING);
};
