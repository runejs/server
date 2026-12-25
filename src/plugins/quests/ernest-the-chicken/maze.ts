import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { LEVERS, LEVER_IDS, QUEST_ID, doorOpens, isDown, leversOf, setLevers } from './stages';

/**
 * The lever maze under the manor's secret passage, where the oil can lies. Six levers (A-F) open and shut nine doors
 * by 2004scape's truth table (stages.ts); the 435 cache draws both from the player's varps, so each lever pulled
 * sends the lot again. Pulling is as OSRS recorded it (recording 3209, t10897 to 11594, four pulls); the locked door is
 * 2004scape's `[oploc1,_haunted_door]`.
 *
 * The 435 cache's maze doors are free-standing objects filling the doorway's tile, not the walls 2004scape had, so
 * the player is walked across the door's tile to the far side, as 2009scape's getWalkData does: west to east for the
 * doors facing west (rotation 0), south to north for those facing south (3).
 */

const LEVER_SOUND = 'rs:sound/lever';
/** The clunk of the doors, a moment after the lever or the foot of the ladder. */
const CLUNK = { id: 'rs:sound/ernest_clunk', delay: 5 };
const LOCKED_SOUND = 'rs:sound/locked';
/** Every door gone through on a film of 25 February 2013 (SLogUIAyXc0, 4:26.8 to 8:28.7). */
const DOOR_OPEN_SOUND = 'rs:sound/iron_door_open';
/** macro_lever_switch_down and _up. */
const LEVER_DOWN_ANIMATION = 2140;
const LEVER_UP_ANIMATION = 2139;

const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

const leverAt = (objectId: number) => LEVERS[LEVER_IDS.indexOf(objectId)];

export const playClunk = (player: Player): void => player.playSound(CLUNK.id, 1, CLUNK.delay);

export const pullLever: objectInteractionActionHandler = async ({ player, object }) => {
    const lever = leverAt(object.objectId);
    const levers = leversOf(player.getQuest(QUEST_ID));
    const goingDown = !isDown(levers, lever);
    await pDelay(player, 0);
    player.playAnimation(goingDown ? LEVER_DOWN_ANIMATION : LEVER_UP_ANIMATION);
    player.playSound(LEVER_SOUND);
    playClunk(player);
    setLevers(player, levers ^ (1 << LEVERS.indexOf(lever)));
    player.sendMessage(`You pull lever ${lever} ${goingDown ? 'down' : 'up'}.`);
    player.sendMessage('You hear a clunk.');
};

export const inspectLever: objectInteractionActionHandler = ({ player, object }) => {
    const down = isDown(leversOf(player.getQuest(QUEST_ID)), leverAt(object.objectId));
    // OSRS recording 3209, t10887
    player.playSound(LEVER_SOUND);
    player.sendMessage(`The lever is ${down ? 'down' : 'up'}.`);
};

/** The two tiles a maze door is used from, the side nearer `from` first: west and east, or south and north. */
export const doorSides = (door: { x: number; y: number; level: number; orientation: number }, from: Position): Position[] => {
    const westToEast = (door.orientation & 1) === 0;
    const [low, high] = westToEast
        ? [new Position(door.x - 1, door.y, door.level), new Position(door.x + 1, door.y, door.level)]
        : [new Position(door.x, door.y - 1, door.level), new Position(door.x, door.y + 1, door.level)];
    const fromHigh = westToEast ? from.x > door.x : from.y > door.y;
    return fromHigh ? [high, low] : [low, high];
};

/** The tile across a maze door from the player. */
export const acrossDoor = (door: { x: number; y: number; level: number; orientation: number }, from: Position): Position =>
    doorSides(door, from)[1];

// UNVERIFIED (CQ-38): that the player is put in the doorway for a tick on the way across. A recording of a maze door used
// would settle it.
const crossDoor = async (player: Player, door: LandscapeObject): Promise<void> => {
    if (!doorOpens(door.objectId, leversOf(player.getQuest(QUEST_ID)))) {
        player.sendMessage('This door is locked.');
        player.playSound(LOCKED_SOUND);
        return;
    }
    const destination = acrossDoor(door, player.position);
    player.playSound(DOOR_OPEN_SOUND);
    player.teleport(new Position(door.x, door.y, door.level));
    await pDelay(player, 0);
    player.teleport(destination);
};

/**
 * A maze door opens only while the levers say so, checked on use as 2004scape does: the client's shut door has no
 * option, but its varps may be a tick behind.
 *
 * Each doorway is closed on one side by an invisible wall (85, inviswall_blockrange) with the door on the tile beyond
 * it, so the map's reach would let the player use a door from one room only. As 2009scape's getDestination does, the
 * player walks to the tile before the door on whichever side they are, and uses it from there.
 */
export const openMazeDoor: objectInteractionActionHandler = ({ player, object, position }) => {
    player.interact({
        target: { kind: 'object', object, position },
        reach: actor => doorSides(object, actor.position).some(side => side.equals(actor.position)),
        approach: actor => doorSides(object, actor.position),
        run: () => crossDoor(player, object),
    });
};
