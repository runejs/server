import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { type CrestState, isDone, stateOf, update } from './stages';

/**
 * The mine east of Ardougne with the perfect gold: three levers and four doors. Lost City 377's quest_crest.rs2; tip.it's guide of 7 August 2006
 * walks its way through, and every step of it goes by these rules.
 */
type Levers = Pick<CrestState, 'northRoomUp' | 'northUp' | 'southUp'>;

interface Lever {
    name: keyof Levers;
    at: { x: number; y: number };
    orientation: number;
    /** What it is once it is up. */
    up: number;
}

/** By what each is while it is down. */
const LEVERS: Record<number, Lever> = {
    2421: { name: 'northUp', at: { x: 2722, y: 9710 }, orientation: 1, up: 2422 },
    2423: { name: 'southUp', at: { x: 2724, y: 9669 }, orientation: 2, up: 2424 },
    2425: { name: 'northRoomUp', at: { x: 2722, y: 9718 }, orientation: 1, up: 2426 },
};
const LEVER_TYPE = 4;
export const LEVER_IDS = Object.entries(LEVERS).flatMap(([down, { up }]) => [Number(down), up]);

const leverUp = ({ at, orientation, up }: Lever): LandscapeObject =>
    ({ objectId: up, x: at.x, y: at.y, level: 0, type: LEVER_TYPE, orientation }) as LandscapeObject;

/** Which of them this player sees up: each has their own. */
const shown = new WeakMap<Player, Set<Lever>>();

/**
 * Has the player see each lever as it stands for them.
 */
// UNVERIFIED (CQ-105): that nobody else sees it, and that it stays up. Lost City has a lever seen by everybody for five minutes and then fall
// back, while the doors go on as if it had not. Tried in Old School; how it was in 2006 nobody shows
export const showLevers = (player: Player): void => {
    const state = stateOf(player);
    const seen = shown.get(player) ?? new Set<Lever>();
    shown.set(player, seen);
    for (const lever of Object.values(LEVERS)) {
        if (state[lever.name] && !seen.has(lever)) {
            player.personalInstance.spawnGameObject(leverUp(lever));
            seen.add(lever);
        } else if (!state[lever.name] && seen.has(lever)) {
            player.personalInstance.despawnGameObject(leverUp(lever));
            seen.delete(lever);
        }
    }
};

/** human_leverdown. */
const PULLS = 834;
const LEVER_SOUND = 'rs:sound/lever';

export const pullLever: objectInteractionActionHandler = ({ player, object }) => {
    const lever = Object.values(LEVERS).find(({ at }) => at.x === object.x && at.y === object.y);
    if (!lever) {
        return;
    }
    const isUp = !stateOf(player)[lever.name];
    player.face(new Position(object.x, object.y + 1, object.level));
    player.playAnimation(PULLS);
    player.playSound(LEVER_SOUND);
    update(player, { [lever.name]: isUp });
    showLevers(player);
    player.sendMessage(`The lever is now ${isUp ? 'up' : 'down'}.`);
};

const DOOR_OPEN = 2428;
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
