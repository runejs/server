import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';

/**
 * The ladders between the surface and the dungeons, caves and sewers that lie 6400 tiles north of it in the map, as
 * 2004Scape's loc_1754, loc_1755, loc_1757 and loc_1759 have them: each lands the player straight above or below the
 * tile they climb from, waiting the arrive delay first (p_arrivedelay), and plays ~climb_ladder's reach up or bend
 * down for the tick before the climb. Down 1759, though, one reaches as well: so recorded ten times of ten, at six of them (OSRS 358 t1364,
 * 1702 t887).
 *
 * loc_1755 has one ladder of its own in 2004Scape, Zanaris's exit at 3222,9588; in the 435 map Zanaris lies elsewhere
 * and no ladder stands there, so every ladder here follows the rule.
 */
const DUNGEON_OFFSET_Y = 6400;

/** Taverley's, White Wolf Mountain's and others of their kind. */
const REACHED_DOWN_LADDER = 'rs:object/1759';
/**
 * Down into a dungeon with a bend: 1754; the one under the Wilderness Agility course (14758), recorded
 * just so (OSRS cap458 t601 to t604); and Golrie's, in the hut north-west of the Tree Gnome Village (5250): the same two ticks
 * and bend (cap1694 t2862 to t2865), to the cellar the 435 map has below it.
 */
const DOWN_LADDERS = ['rs:object/1754', 'rs:object/14758', 'rs:object/5250'];
/** Up out of one: 1755, and 1757. */
const UP_LADDERS = ['rs:object/1755', 'rs:object/1757'];

/** human_reachforladder going up, human_pickupfloor going down (2004Scape's ~climb_ladder; OSRS's 828 and 827). */
const CLIMB_UP_ANIMATION = 828;
const CLIMB_DOWN_ANIMATION = 827;

/**
 * Climbing plays the animation for a tick, during which the player is delayed, before arriving at the other end.
 */
const CLIMB_TICKS = 1;

const climb = async ({ player }: ObjectInteractionAction, offsetY: number, animation: number, lands?: Position): Promise<void> => {
    const destination = lands?.copy() ?? new Position(player.position.x, player.position.y + offsetY, player.position.level);
    player.playAnimation(animation);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(destination);
};

export const enterDungeon: objectInteractionActionHandler = details => climb(details, DUNGEON_OFFSET_Y, CLIMB_DOWN_ANIMATION);

export const reachDownIntoDungeon: objectInteractionActionHandler = details => climb(details, DUNGEON_OFFSET_Y, CLIMB_UP_ANIMATION);

/** Down one of these to where it lands everybody, whatever side they climb from. */
export const climbsDownTo =
    (lands: Position): objectInteractionActionHandler =>
    details =>
        climb(details, 0, CLIMB_DOWN_ANIMATION, lands);

/** Out of Varrock's sewers one stands beside the manhole and not on it (OSRS 3275 t21610). */
const VARROCK_SEWERS = { ladder: { x: 3237, y: 9858 }, lands: new Position(3236, 3458, 0) };

export const exitDungeon: objectInteractionActionHandler = details => {
    const { ladder, lands } = VARROCK_SEWERS;
    const isVarrocks = details.position.x === ladder.x && details.position.y === ladder.y;
    return climb(details, -DUNGEON_OFFSET_Y, CLIMB_UP_ANIMATION, isVarrocks ? lands : undefined);
};

export default {
    pluginId: 'rs:dungeon_ladders',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: DOWN_LADDERS,
            options: ['climb-down'],
            walkTo: true,
            scriptArriveDelay: true,
            handler: enterDungeon,
        },
        {
            type: 'object_interaction',
            objectIds: REACHED_DOWN_LADDER,
            options: ['climb-down'],
            walkTo: true,
            scriptArriveDelay: true,
            handler: reachDownIntoDungeon,
        },
        {
            type: 'object_interaction',
            objectIds: UP_LADDERS,
            options: ['climb-up'],
            walkTo: true,
            scriptArriveDelay: true,
            handler: exitDungeon,
        },
    ],
};
