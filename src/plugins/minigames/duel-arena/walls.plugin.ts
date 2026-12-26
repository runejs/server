import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { WNES, directionData } from '@engine/world/direction';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { filter, merge, take } from 'rxjs';
import { GROUNDS, RINGS } from './arenas';

/**
 * The walls of the walkways over the Duel Arena: "Lean against the wall to get a better view!" (the 435's own words on them). One
 * leans on it, and the camera hangs over the ring below until they walk off (Lost City 377, duel_arena_lean.rs2; the RuneScape wiki).
 *
 * UNVERIFIED (DA-10): where the camera hangs, the ticks, and the words to one the wall cannot be reached by are Lost City's, which marks
 * two of its eight places as guesses. The film XeLm7FRoYIA (25 June 2007) has "Lean against" clicked at 1:09: what it shows next would
 * settle the camera.
 */
const WALLS = ['rs:object/3077', 'rs:object/3078', 'rs:object/3079', 'rs:object/3082', 'rs:object/3083'];
const DIAGONAL = 9;
const LEANS = 915;
const LEANING = scriptedStance(916, 916);

/** A tile from which the camera is reckoned, on the walkway round a ring: a corner of it, or the middle of a side. */
interface Lookout {
    x: number;
    y: number;
    /** Which way it lies from the ring's middle: -1, 0 or 1 to the east and to the north. */
    east: number;
    north: number;
}

/** How far a ring's lookouts lie from its middle. */
const ASIDE = { x: 15, y: 9 };
/** Behind the middle of a side and high up, looking down over it; from a corner lower down, and slantwise. */
const FROM_A_SIDE = { back: 8, height: 1926, looks: { back: 3, height: 1276 } };
const FROM_A_CORNER = { back: { x: 6, y: 2 }, height: 1980, looks: { on: 1, height: 1155 } };

/** Clockwise from the north-west, as Lost City has them: the first of two that are as near is the one. */
const AROUND = [
    [-1, 1],
    [0, 1],
    [1, 1],
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, -1],
    [-1, 0],
];
const LOOKOUTS: readonly Lookout[] = [...RINGS]
    .map(({ x, y, w, h }) => ({ x: x + (w - 1) / 2, y: y + (h - 1) / 2 }))
    .sort((one, other) => other.y - one.y || one.x - other.x)
    .flatMap(middle => AROUND.map(([east, north]) => ({ x: middle.x + east * ASIDE.x, y: middle.y + north * ASIDE.y, east, north })));

export const lookoutNear = ({ x, y }: { x: number; y: number }): Lookout => {
    const far = (one: Lookout): number => Math.abs(one.x - x) + Math.abs(one.y - y);
    return LOOKOUTS.reduce((nearest, one) => (far(one) < far(nearest) ? one : nearest));
};

const lookDown = (player: Player, { x, y, east, north }: Lookout): void => {
    if (east !== 0 && north !== 0) {
        const { back, height, looks } = FROM_A_CORNER;
        player.camera.moveTo({ x: x + east * back.x, y: y + north * back.y, height });
        player.camera.lookAt({ x, y: y - north * looks.on, height: looks.height });
        return;
    }
    const { back, height, looks } = FROM_A_SIDE;
    player.camera.moveTo({ x: x + east * back, y: y + north * back, height });
    player.camera.lookAt({ x: x + east * looks.back, y: y + north * looks.back, height: looks.height });
};

/** What takes a player who leans off the wall again. */
const leaning = new WeakMap<Player, () => void>();

const standUp = (player: Player): void => leaning.get(player)?.();

const holdsTheWall = (player: Player): void => {
    player.overrideStance(LEANING);
    const stopListening = player.onLogout(() => standUp(player));
    const walksOff = merge(player.interrupted$.pipe(filter(reason => reason === 'movement')), player.walkingQueue.movementEvent$)
        .pipe(take(1))
        .subscribe(() => standUp(player));
    leaning.set(player, () => {
        leaning.delete(player);
        stopListening();
        walksOff.unsubscribe();
        player.stopAnimation();
        player.overrideStance(null);
        player.camera.reset();
    });
};

/** The tile one looks at over the wall: straight across it, or from a slanting piece towards the ring. */
const across = ({ position }: Player, { type, orientation }: LandscapeObject, { x, y, east, north }: Lookout): Position => {
    if (type === DIAGONAL) {
        const middle = { x: x - east * ASIDE.x, y: y - north * ASIDE.y };
        return new Position(position.x + Math.sign(middle.x - position.x), position.y + Math.sign(middle.y - position.y), position.level);
    }
    const { deltaX, deltaY } = directionData[WNES[orientation]];
    return new Position(position.x + deltaX, position.y + deltaY, position.level);
};

const lean: objectInteractionActionHandler = async ({ player, object, position: wall }) => {
    const { delayManager } = player;
    try {
        if (object.type !== DIAGONAL && !player.position.equals(wall)) {
            if (!hasLineOfWalk(player.position, wall, player.instance)) {
                player.sendMessage("I can't reach that.");
                return;
            }
            standUp(player);
            player.jumpTo(wall);
            await delayManager.scriptDelay(0);
        }
        standUp(player);
        const lookout = lookoutNear(player.position);
        player.face(across(player, object, lookout));
        await delayManager.scriptDelay(1);
        player.playAnimation(LEANS);
        await delayManager.scriptDelay(0);
        lookDown(player, lookout);
        holdsTheWall(player);
    } catch {
        // Logged out meanwhile
    }
};

export default {
    pluginId: 'rs:duel_arena_walls',
    hooks: [
        { type: 'object_interaction', objectIds: WALLS, options: 'lean against', walkTo: true, handler: lean },
        // Taken off the walkway some other way than on foot: into a ring for a duel, or away by a spell
        { type: 'area_enter', areas: [...RINGS], handler: ({ player }) => standUp(player) },
        { type: 'area_leave', areas: [GROUNDS], handler: ({ player }) => standUp(player) },
    ],
} satisfies ContentPlugin;
