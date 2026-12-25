import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { take } from 'rxjs/operators';
import { piecesOf } from './rooms';

/**
 * Sitting down on a house's chairs and benches. The way down is recorded for a workshop's stool (OSRS, cap91 ticks 22552 to 22559): over to it from
 * a tile in front, late in the tick, sitting from the next; up again with the first step away.
 */
/** chair_sit and chair_get_up, square to the room or a corner turned: Jagex's names for them. */
const Sit = { down: [4103, 4104], up: [4105, 4106] };
const SIT_DELAY = 17;
/** A corner turned. */
const DIAGONAL = 11;
/** Where a seat faces by its turn: south as it is made, then round with the clock. */
const FACING = [2, 3, 0, 1] as const;

/** How one sits in each, by its object: chair_sit_ready_chair1 and so on, each with its corner-turned one behind it. */
const CHAIRS = [4073, 4075, 4079, 4081, 4083, 4085, 4087];
/** chair_sit_ready_diningchairs_1 and so on. */
const FIRST_BENCH = 4089;
/** chair_sit_ready_throne_1 and so on. */
const FIRST_THRONE = 4111;
/** The audience's benches in a throne room are the last three of the dining room's. */
const AUDIENCE = 4;
const seats = new Map<number, number>([
    ...piecesOf('parlour', 'chair_1').map(({ objects }, place): [number, number] => [objects[0], CHAIRS[place]]),
    ...piecesOf('dining_room', 'bench_1').map(({ objects }, place): [number, number] => [objects[0], FIRST_BENCH + 2 * place]),
    ...piecesOf('throne_room', 'throne').map(({ objects }, place): [number, number] => [objects[0], FIRST_THRONE + place]),
    ...piecesOf('throne_room', 'seating_1').map(({ objects }, place): [number, number] => [
        objects[0],
        FIRST_BENCH + 2 * (AUDIENCE + place),
    ]),
]);

/**
 * Sits the player down on a tile, and has them get up with their next step: whether they sit there. They keep their seat if they have it already;
 * nobody sits on another's lap.
 */
export const sitOn = async (player: Player, seat: Position, facing: 0 | 1 | 2 | 3, turned: 0 | 1 = 0): Promise<boolean> => {
    const { instance } = player;
    if (player.position.equals(seat)) {
        return true;
    }
    if (player.delayManager.isDelayed() || [...instance.players.values()].some(({ position }) => position.equals(seat))) {
        return false;
    }
    player.playAnimation({ id: Sit.down[turned], delay: SIT_DELAY });
    player.exactMove(seat, 30, facing, true, SIT_DELAY);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return false;
    }
    if (!player.position.equals(seat)) {
        return false;
    }
    player.walkingQueue.movementEvent$.pipe(take(1)).subscribe(position => {
        // Not when they have left by other means, and walk somewhere else
        if (player.instance === instance && position.distanceBetween(seat) < 3) {
            player.playAnimation(Sit.up[turned]);
        }
    });
    return true;
};

const sitDown: objectInteractionActionHandler = async ({ player, object }) => {
    const { x, y, level, type, orientation, objectId } = object;
    const turned = type === DIAGONAL ? 1 : 0;
    if (await sitOn(player, new Position(x, y, level), FACING[orientation], turned)) {
        player.playAnimation(seats.get(objectId)! + turned);
    }
};

export default {
    pluginId: 'rs:house_seats',
    hooks: [{ type: 'object_interaction', objectIds: [...seats.keys()], options: 'sit-on', walkTo: true, handler: sitDown }],
} satisfies ContentPlugin;
