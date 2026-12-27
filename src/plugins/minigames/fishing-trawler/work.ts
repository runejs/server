import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { Mood } from '@plugins/quests/mesanim';
import { take } from '@plugins/skills/cooking/by-hand';
import { AMIDSHIPS, HOLD, isByTheWreck, isInTheFlooded, isOnBoard } from './places';
import { Trip } from './trip';

/**
 * The work on board (Lost City 377, trawler_flood.rs2, trawler_net.rs2 and trawler_bailing_bucket.rs2): swamp paste on the leaks, rope for the net, and the bucket. On film
 * are the bailing and the emptying, that one needn't bail yet, and the net's lines (XtcZ1VTN9ik, 27 June 2007; Yzu2wp2hJOw, 24 March; scKmu6QETRw, 4 August).
 */
const PASTE = 'rs:swamp_paste';
const ROPE = 'rs:rope';
export const BUCKET = { empty: 'rs:bailing_bucket', full: 'rs:bailing_bucket:585' };
const Movement = { reachesDown: 827, reachesOut: 832, climbsUp: 828 };
const MENDS = 'rs:sound/pick';

/** The trip of whoever is on board of it. */
const tripOf = (player: Player): Trip | undefined => (Trip.underWay?.has(player) && isOnBoard(player) ? Trip.underWay : undefined);

const fill = async (player: Player, leak: { x: number; y: number }): Promise<void> => {
    if (!player.inventory.has(gameId(PASTE))) {
        player.sendMessage("You'll need some swamp paste to fill that.");
        return;
    }
    player.playAnimation(Movement.reachesOut);
    player.playSound(MENDS);
    await player.delayManager.scriptDelay(0);
    const trip = tripOf(player);
    // Another may have been quicker
    const plank = trip?.leaksAt(leak);
    if (trip && plank !== undefined && take(player, [PASTE])) {
        trip.mendLeak(plank);
    }
};
export const fillLeak: objectInteractionActionHandler = ({ player, object }) => fill(player, object);
export const pasteOnLeak: itemOnObjectActionHandler = ({ player, object }) => fill(player, object);

/** UNVERIFIED (MF-172): how often the net is mended, 30 of 256 at level 1 to always at 99: Lost City's, "mostly guessed". */
const MENDED_OF_256: [number, number] = [30, 300];
const CRAFTING_EXPERIENCE = 5;
export const inspectNet: objectInteractionActionHandler = async ({ player }) => {
    const trip = tripOf(player);
    const ripped = trip?.netIsRipped === true;
    const hasRope = player.inventory.has(gameId(ROPE));
    const mends = ripped && hasRope && statRandom(player.skills.crafting.level, ...MENDED_OF_256);
    if (mends) {
        trip.mendNet();
    }
    player.playAnimation(Movement.reachesDown);
    await player.delayManager.scriptDelay(0);
    if (!ripped) {
        player.sendMessage('The net is not damaged.');
    } else if (!hasRope) {
        player.sendMessage("You'll need some rope to fix it.");
    } else if (!mends) {
        player.sendMessage('You fail to repair the net in the harsh conditions.');
    } else {
        player.sendMessage('You manage to fix the net.');
        player.skills.addExp('crafting', CRAFTING_EXPERIENCE);
        take(player, [ROPE]);
    }
};
export const ropeOnNet: itemOnObjectActionHandler = ({ player }) =>
    dialogue([player], [player => [Mood.neutral, "I need to inspect it first, I'll fix it if it needs doing."]]);

/** Puts one bucket in the other's place, if it is still there. */
const changeBucket = (player: Player, slot: number, from: string, to: string): boolean => {
    if (player.inventory.items[slot]?.itemId !== gameId(from)) {
        return false;
    }
    player.inventory.set(slot, { itemId: gameId(to), amount: 1 });
    return true;
};

export const bailWith: itemInteractionActionHandler = async ({ player, itemSlot }) => {
    if (isByTheWreck(player)) {
        player.sendMessage("It's a bit late for that!");
        return;
    }
    if (!isInTheFlooded(player)) {
        player.sendMessage("You don't really need to bail yet.");
        return;
    }
    if (player.position.level !== HOLD) {
        player.sendMessage('You need to go down into the hold to bail.');
        return;
    }
    player.playAnimation(Movement.reachesDown);
    player.sendMessage('You fill your bucket with water.');
    await player.delayManager.scriptDelay(0);
    if (changeBucket(player, itemSlot, BUCKET.empty, BUCKET.full)) {
        tripOf(player)?.bail();
    }
};

/** Over the nearer side of the hold, for which one in the middle takes a step first; elsewhere it is only poured out. */
export const emptyBucket: itemInteractionActionHandler = async ({ player, itemSlot }) => {
    if (isInTheFlooded(player) && player.position.level === HOLD) {
        const { x, y, level } = player.position;
        const side = y > AMIDSHIPS.y ? 1 : -1;
        if (y === AMIDSHIPS.y) {
            player.teleport(new Position(x, y - 1, level));
            await player.delayManager.scriptDelay(1);
        }
        player.face(new Position(x, player.position.y + side, level));
        player.sendMessage('You tip the water over the side.');
        player.playAnimation(Movement.reachesOut);
    } else {
        player.sendMessage('You tip the water out of the bucket.');
        player.playAnimation(Movement.reachesDown);
    }
    await player.delayManager.scriptDelay(0);
    changeBucket(player, itemSlot, BUCKET.full, BUCKET.empty);
};

/** Beside the ladder's own tile, by the way it stands (shipladders.rs2). */
const BESIDE_LADDER: [dx: number, dy: number][] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
];
export const climbShipsLadder: objectInteractionActionHandler = async ({ player, object, option }) => {
    const way = option === 'climb-up' ? 1 : -1;
    const [dx, dy] = BESIDE_LADDER[object.orientation & 3];
    player.playAnimation(way === 1 ? Movement.climbsUp : Movement.reachesDown);
    await player.delayManager.scriptDelay(0);
    player.teleport(new Position(object.x + way * dx, object.y + way * dy, player.position.level + way));
};
