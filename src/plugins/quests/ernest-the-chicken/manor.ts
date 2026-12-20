import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { INVISIBLE_WALL, onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { CLOSET_KEY, setLevers } from './stages';

/**
 * Draynor Manor's doors, its secret passage and the ladder to the lever maze, as 2004scape's quest_haunted has them,
 * with 2009scape's DraynorManorPlugin for the lines. The 435 cache rebuilt the manor's doors with new models, and
 * with them the open leaves the scripts swing into place: 11445 for the closet door (2004scape's desertdoor_inactive),
 * 11446 and 11447 for the front doors (opencastledoubledoorl and doubledoorhingel) and 11448 for the back door.
 */

const LOCKED_SOUND = 'rs:sound/locked';
const LEVER_SOUND = 'rs:sound/lever';
/** The bookcases moving aside: 2004scape plays coffin_open (Jagex's 54). */
const BOOKCASE_SOUND = 'rs:sound/coffin_open';

/** human_leverdown, the passage lever's pull; human_reachforladder and human_pickupfloor, the ladders. */
const LEVER_ANIMATION = 834;
const CLIMB_UP_ANIMATION = 828;
const CLIMB_DOWN_ANIMATION = 827;

const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

const objectAt = (player: Player, objectId: number, x: number, y: number, level = 0): LandscapeObject | null =>
    activeWorld.findObjectAtLocation(player, objectId, new Position(x, y, level)).object;

/** Puts `shown` in place of `hidden` for a while, then puts them back. */
const swapFor = async (player: Player, hidden: LandscapeObject[], shown: LandscapeObject[], ticks: number): Promise<void> => {
    const instance = player.instance;
    hidden.forEach(object => instance.hideGameObject(object));
    shown.forEach(object => instance.spawnGameObject(object));
    await schedule(ticks);
    // The spawned ones go before the hidden come back: one on a hidden object's tile and slot would take it with it
    shown.forEach(object => instance.despawnGameObject(object));
    hidden.forEach(object => instance.showGameObject(object));
};

/** The front doors: 134 (west leaf) and 135, the north edge of the doorway's two tiles. */
const FRONT_DOORS = [
    { id: 134, x: 3108, leaf: 11446, turn: 0 },
    { id: 135, x: 3109, leaf: 11447, turn: 2 },
];
const FRONT_DOOR_Y = 3353;
/**
 * The front doors as OSRS recording 3209 has them: they open with bigdoor_open on the tick the player steps in, the
 * slam comes the next tick with its message and bigdoor_close, and they are shut again the tick after.
 */
const FRONT_DOORS_OPEN_TICKS = 2;
const FRONT_DOORS_OPEN_SOUND = 'rs:sound/bigdoor_open';
const FRONT_DOORS_SLAM_SOUND = 'rs:sound/bigdoor_close';

/**
 * The front doors let a player in, and slam shut behind them; from the inside they will not open (2004scape's
 * `[oploc1,_manor_entrance]`, 2009scape's line and its full stop). The way out is the back door.
 */
export const openFrontDoors: objectInteractionActionHandler = async ({ player, position }) => {
    if (player.position.y > FRONT_DOOR_Y) {
        player.sendMessage("The doors won't open.");
        return;
    }
    const doors = FRONT_DOORS.map(door => ({ door, object: objectAt(player, door.id, door.x, FRONT_DOOR_Y) })).filter(
        (found): found is { door: (typeof FRONT_DOORS)[number]; object: LandscapeObject } => found.object !== null,
    );
    const walls = doors.map(({ object }) => ({ ...object, objectId: INVISIBLE_WALL }));
    const leaves = doors.map(({ door, object }) => ({ ...object, objectId: door.leaf, y: FRONT_DOOR_Y + 1, orientation: door.turn }));
    void swapFor(
        player,
        doors.map(({ object }) => object),
        [...walls, ...leaves],
        FRONT_DOORS_OPEN_TICKS,
    );
    player.playSound(FRONT_DOORS_OPEN_SOUND);
    player.teleport(new Position(position.x, FRONT_DOOR_Y + 1, 0));
    // p_delay(0): the next tick
    await pDelay(player, 0);
    player.sendMessage('The doors slam shut behind you.');
    player.playSound(FRONT_DOORS_SLAM_SOUND);
};

/** The back door, an ordinary door the player walks through (2004scape's category door_open_and_close). */
const BACK_DOOR_LEAF = 11448;

export const openBackDoor: objectInteractionActionHandler = async ({ player, object }) => {
    await walkThroughDoor(player, object, BACK_DOOR_LEAF, onDoorAxis(player, object));
};

/**
 * The closet behind the stairs, where the rubber tube lies: locked both ways. 2009scape opens it for a player
 * carrying the key; 2004scape has the key used on it, with its two lines. Both work here.
 */
const CLOSET_DOOR_LEAF = 11445;

const throughClosetDoor = async (player: Player, door: LandscapeObject): Promise<void> => {
    player.sendMessage('You unlock the door.');
    player.sendMessage('You go through the door.');
    await walkThroughDoor(player, door, CLOSET_DOOR_LEAF, onDoorAxis(player, door));
};

export const openClosetDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (!player.inventory.has(CLOSET_KEY)) {
        player.sendMessage('The door is locked.');
        player.playSound(LOCKED_SOUND);
        return;
    }
    await throughClosetDoor(player, object);
};

export const keyOnClosetDoor: itemOnObjectActionHandler = async ({ player, object }) => {
    await throughClosetDoor(player, object);
};

/**
 * The secret passage behind the library's bookcases (155 to the south, 156 to the north): both give way for three
 * ticks, their open halves (157) standing a tile further along the wall and an invisible wall in the gap, and the
 * player is through (2004scape's `@manor_bookcase_door`).
 */
const BOOKCASES = [
    { id: 155, y: 3358, open: { y: 3357 } },
    { id: 156, y: 3359, open: { y: 3360 } },
];
const BOOKCASE_X = 3097;
const OPEN_BOOKCASE = 157;
const BOOKCASES_OPEN_TICKS = 3;

const openBookcases = (player: Player): void => {
    const closed = BOOKCASES.map(bookcase => objectAt(player, bookcase.id, BOOKCASE_X, bookcase.y)).filter(
        (object): object is LandscapeObject => object !== null,
    );
    const walls = closed.map(object => ({ ...object, objectId: INVISIBLE_WALL }));
    const open = closed.map((object, i) => ({ ...object, objectId: OPEN_BOOKCASE, y: BOOKCASES[i].open.y }));
    void swapFor(player, closed, [...walls, ...open], BOOKCASES_OPEN_TICKS);
    player.playSound(BOOKCASE_SOUND);
};

/** Searching a bookcase from the library finds the door; from the passage side it does nothing (2004scape). */
export const searchBookcase: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.x < BOOKCASE_X) {
        return;
    }
    player.sendMessage("You've found a secret door!");
    await pDelay(player, 0);
    openBookcases(player);
    player.teleport(new Position(BOOKCASE_X - 1, object.y, 0));
};

/**
 * The lever inside the passage opens the bookcases from behind: pulled down for four ticks, the player steps north
 * and goes through to the library (2004scape's `[oploc1,hauntedleverup]`, 2009scape's line and animation).
 */
const PASSAGE_LEVER_DOWN = 161;
const PASSAGE_LEVER_DOWN_TICKS = 4;

export const pullPassageLever: objectInteractionActionHandler = async ({ player, object }) => {
    await pDelay(player, 0);
    player.face(new Position(player.position.x + 1, player.position.y, 0), false);
    player.sendMessage('The lever opens the secret door!');
    player.playAnimation(LEVER_ANIMATION);
    player.playSound(LEVER_SOUND);
    void player.instance.replaceGameObject(PASSAGE_LEVER_DOWN, object, PASSAGE_LEVER_DOWN_TICKS);
    const stepNorth = new Position(player.position.x, player.position.y + 1, 0);
    player.teleport(stepNorth);
    await pDelay(player, 1);
    // @manor_bookcase_door's own p_delay(0)
    await pDelay(player, 0);
    openBookcases(player);
    player.teleport(new Position(stepNorth.x + 2, stepNorth.y, 0));
};

/**
 * The ladder between the passage and the lever maze. Climbing either way puts every lever back up (2004scape's
 * `~reset_haunted_levers`), which is how a player starts the maze over.
 */
const MAZE_LANDING = new Position(3116, 9754, 0);
const PASSAGE_LANDING = new Position(3092, 3361, 0);

const climb = async (player: Player, to: Position, animation: number): Promise<void> => {
    setLevers(player, 0);
    player.playAnimation(animation);
    await pDelay(player, 0);
    player.teleport(to);
};

export const climbDownToMaze: objectInteractionActionHandler = ({ player }) => climb(player, MAZE_LANDING, CLIMB_DOWN_ANIMATION);

export const climbUpFromMaze: objectInteractionActionHandler = ({ player }) => climb(player, PASSAGE_LANDING, CLIMB_UP_ANIMATION);
