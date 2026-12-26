import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { type CrestState, isDone, stateOf, update } from './stages';

/**
 * The mine east of Ardougne with the perfect gold: three levers and four doors. Lost City 377's quest_crest.rs2; tip.it's guide of 7 August 2006
 * walks its way through, and every step of it goes by these rules.
 */
type Levers = Pick<CrestState, 'northRoomUp' | 'northUp' | 'southUp'>;

/** Each lever by what it is down and up. */
const LEVERS: { name: keyof Levers; down: number; up: number }[] = [
    { name: 'northUp', down: 2421, up: 2422 },
    { name: 'southUp', down: 2423, up: 2424 },
    { name: 'northRoomUp', down: 2425, up: 2426 },
];
export const LEVER_IDS = LEVERS.flatMap(({ down, up }) => [down, up]);

/** human_leverdown. */
const PULLS = 834;
const LEVER_SOUND = 'rs:sound/lever';
/** "Tested on OSRS, levers revert to original state after 5 mins" (Lost City). */
const FALLS_BACK_AFTER = standsFor(500);

/**
 * The lever turns for everybody and falls back in time, while how it stands for the player goes on by itself, for their doors. So a pull is up
 * or down by the lever they see: one that has fallen back is put up again by whoever has had it up all along.
 *
 * UNVERIFIED (CQ-105 c; settled, coordinator, 26 December 2026): Lost City's alone, tried in Old School; how it was in 2006 nobody shows.
 */
export const pullLever: objectInteractionActionHandler = ({ player, object }) => {
    const lever = LEVERS.find(({ down, up }) => object.objectId === down || object.objectId === up);
    if (!lever) {
        return;
    }
    const isUp = object.objectId === lever.down;
    player.face(new Position(object.x, object.y + 1, object.level));
    player.playAnimation(PULLS);
    player.playSound(LEVER_SOUND);
    void showStage(player.instance, object, isUp ? lever.up : lever.down, FALLS_BACK_AFTER);
    update(player, { [lever.name]: isUp });
    player.sendMessage(`The lever is now ${isUp ? 'up' : 'down'}.`);
};

/**
 * Lost City swings them to 2428, which looks the same, but is a shut door by the cache itself: "This door is closed by an unknown mechanism",
 * with an Open that nothing answers. This is the leaf of every other door of their look.
 */
const DOOR_OPEN = 1532;
/** When each door opens, by its number. */
export const DOORS: Record<number, (levers: Levers) => boolean> = {
    2431: ({ northUp, southUp }) => !northUp && southUp,
    2427: ({ northUp, southUp }) => northUp && southUp,
    2429: ({ northUp, southUp }) => northUp && !southUp,
    2430: ({ northUp, southUp, northRoomUp }) => northUp && !southUp && northRoomUp,
};
const TO_THE_GOLD = 2430;

export const openDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const isOpen = DOORS[object.objectId](stateOf(player)) || (object.objectId === TO_THE_GOLD && isDone(player));
    if (!isOpen) {
        player.sendMessage('This door is locked.');
        return;
    }
    await walkThroughDoor(player, object, DOOR_OPEN, onDoorAxis(player, object));
};
