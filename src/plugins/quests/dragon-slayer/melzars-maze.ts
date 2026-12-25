import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { isPlayer } from '@engine/world/actor/util';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import type { MapChest } from './chests';
import {
    BLUE_KEY,
    GREEN_KEY,
    LOOT_TICKS,
    MAGENTA_KEY,
    MAZE_DEMON,
    MAZE_GHOST,
    MAZE_RAT,
    MAZE_SKELETON,
    MAZE_ZOMBIE,
    MELZAR,
    MELZARS_MAP_PART,
    ORANGE_KEY,
    RED_KEY,
    YELLOW_KEY,
} from './stages';

/**
 * Melzar's Maze, north-west of Rimmington: Lost City 377's melzars_maze.rs2. Oziach's maze key opens the front door
 * (which never opens by hand); inside, each of the maze's creatures drops the key to the next coloured door, which
 * crumbles as it opens it: the giant rats the red, the ghosts the orange, the skeletons the yellow, and in the
 * cellar the zombies the blue, Melzar the magenta and the lesser demon the green. Past the green door is the chest
 * with the first piece of the map (chests.ts). The exit door lets the player out only.
 */

/**
 * The leaf each door here swings to, which looks like it: the cache has one of every colour, next to one another. On a film of 23 March
 * 2013 (3eX72hQ7-PU, 22:29 and 23:24) the front door and the red one stand open in their own look. Lost City has a house's yellow
 * door (1535) for all of them.
 */
export const DOOR_LEAVES: { [door: number]: number } = {
    2595: 1532,
    2596: 9464,
    2597: 9465,
    2598: 9466,
    2599: 9467,
    2600: 9468,
    2601: 9469,
    2602: 1532,
};
const LOCKED_SOUND = 'rs:sound/locked';
/** human_pickupfloor: ~climb_ladder going down. */
const CLIMB_DOWN_ANIMATION = 827;
/** The cellar, 6400 tiles north of the maze. */
const CELLAR_OFFSET_Y = 6400;

export const MELZARS_CHEST: MapChest = { shut: 2603, open: 2604, piece: MELZARS_MAP_PART };

/**
 * The key each of the maze's creatures drops, for whoever killed it. One of each kind bears it, among others that look the same
 * (a video of 28 February 2007, tmPf68hogzw: the first rat and two ghosts without, and every guide's "until you get a key"): the
 * cache has a rat and a skeleton of its own for each, and four of the five ghosts are ordinary ones (104) here.
 */
// UNVERIFIED (CQ-52): which of the five ghosts it is, and that both zombies have the blue key, as Lost City has them. A film of
// the cellar's zombies, and of the ghosts killed one after the other, would settle it.
export const KEY_DROPS: Record<string, string> = {
    [MAZE_RAT]: RED_KEY,
    [MAZE_GHOST]: ORANGE_KEY,
    [MAZE_SKELETON]: YELLOW_KEY,
    [MAZE_ZOMBIE]: BLUE_KEY,
    [MELZAR]: MAGENTA_KEY,
    [MAZE_DEMON]: GREEN_KEY,
};

/** The front door: never by hand. */
export const openFrontDoor: objectInteractionActionHandler = ({ player }) => {
    player.playSound(LOCKED_SOUND);
    player.sendMessage('The door is securely locked.');
};

/** The maze key opens it from either side, and stays. */
export const mazeKeyOnFrontDoor: itemOnObjectActionHandler = ({ player, object }) =>
    walkThroughDoor(player, object, DOOR_LEAVES[object.objectId], onDoorAxis(player, object));

/** The exit door, from inside only. */
export const openExitDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (!onDoorAxis(player, object)) {
        player.sendMessage('The door is locked.');
        return;
    }
    await walkThroughDoor(player, object, DOOR_LEAVES[object.objectId], true);
};

export const openColouredDoor: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('This door is securely locked.');
};

/** Its own key opens a coloured door from either side, and is used up. */
export const keyOnColouredDoor: itemOnObjectActionHandler = async ({ player, object, item }) => {
    // As on a video of 14 January 2007 (kCMB4I_aJJM, 1:00) and in Lost City 377
    player.sendMessage('The key disintegrates as it unlocks the door...');
    player.removeFirstItem(item.itemId);
    await walkThroughDoor(player, object, DOOR_LEAVES[object.objectId], onDoorAxis(player, object));
};

/** Down into the cellar, straight below the player (no arrive delay, as Lost City 377's funladdertop). */
export const climbDownToCellar: objectInteractionActionHandler = async ({ player }) => {
    const below = player.position.clone();
    below.y += CELLAR_OFFSET_Y;
    player.playAnimation(CLIMB_DOWN_ANIMATION);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.teleport(below);
};

/** One of the maze's creatures killed: its key on the ground where it died, for its killer. */
export const mazeCreatureDied: npcDeathActionHandler = ({ npc, killer }) => {
    const key = KEY_DROPS[npc.key];
    if (!key || !killer || !isPlayer(killer)) {
        return;
    }
    npc.instance.spawnWorldItem({ itemId: gameId(key), amount: 1 }, npc.position.clone(), { owner: killer, expires: LOOT_TICKS });
};
