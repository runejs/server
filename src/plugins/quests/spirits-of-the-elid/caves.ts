import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { darken, lighten } from '@engine/interface/fade';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { Glide, onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { passes } from './doors';
import { ANCESTRAL_KEY, BALLAD, ROBE_BOTTOMS, ROBE_TOP, Stage, carries, isDone, reaches, stageOf, stateOf } from './stages';

/** Down to the source of the Elid and through its two great doors: OSRS 1788, t5029 to t5058 and t5278; the way out again 1858, t7621. */
const BY_THE_ROOT = new Position(3371, 3129, 0);
const ROPE_AT = new Position(3371, 3130, 0);
const UP_THE_ROPE = new Position(3371, 3132, 0);
const IN_THE_CAVE = new Position(3349, 9536, 0);

/** elid_climbing_rope_up_3x3 */
const ROPE_UP = { objectId: 10392, x: ROPE_AT.x, y: ROPE_AT.y, level: 0, type: 10, orientation: 2 };
/** elid_rope_lasso and elid_climb_rope */
const Seq = { THROWS_ROPE: 2910, CLIMBS: 2909 };
const Sound = { LASSO: 'rs:sound/se_lassoo', ROPE: 'rs:sound/ropeclimb' };
const THROWN_AFTER = 30;
const CLIMB = { from: 15, until: 120 };
const CAMERA = {
    at: new Position(3368, 3134, 0),
    height: 1175,
    looks: new Position(3372, 3130, 0),
    lookHeight: 25,
    speed: 1,
    acceleration: 200,
};

const climbsIn = async (player: Player): Promise<void> => {
    const { outgoingPackets, delayManager } = player;
    outgoingPackets.snapCameraTo(CAMERA.at, CAMERA.height, CAMERA.speed, CAMERA.acceleration);
    outgoingPackets.turnCameraTowards(CAMERA.looks, CAMERA.lookHeight, CAMERA.speed, CAMERA.acceleration);
    try {
        player.playAnimation({ id: Seq.THROWS_ROPE, delay: THROWN_AFTER });
        player.playSound(Sound.LASSO, 1, THROWN_AFTER);
        await delayManager.scriptDelay(3);
        player.personalInstance.spawnGameObject(ROPE_UP);
        player.exactMove(UP_THE_ROPE.copy(), CLIMB.until, Glide.NORTH, false, CLIMB.from, ROPE_AT.copy());
        player.playAnimation(Seq.CLIMBS);
        player.playSound(Sound.ROPE);
        player.playSound(Sound.ROPE);
        await delayManager.scriptDelay(2);
        reaches(player, Stage.inTheCaves);
        void darken(player);
        await delayManager.scriptDelay(1);
        player.personalInstance.despawnGameObject(ROPE_UP);
        await delayManager.scriptDelay(1);
        player.teleport(IN_THE_CAVE.copy());
        void lighten(player);
    } finally {
        player.personalInstance.despawnGameObject(ROPE_UP);
        if (!player.hasLeft) {
            outgoingPackets.resetCamera();
        }
    }
};

/** How far off the root one stands who throws the rope: over rock nobody walks on. */
export const THROWS_AS_FAR = 3;

/** The rope is not used up. */
export const ropeOnRoot = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (stageOf(player) < Stage.hasBallad) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await onObstacle(player, async () => {
        await walkOverTo(player, BY_THE_ROOT.x, BY_THE_ROOT.y);
        await climbsIn(player);
    });
};

export const leavesCave: objectInteractionActionHandler = ({ player }) => {
    player.teleport(BY_THE_ROOT.copy());
};

/** "Clad all in the robes for She": without them, or without the ballad that says so, the key does not turn. */
const isCladForShe = (player: Player): boolean =>
    player.isItemEquipped(ROBE_TOP) && player.isItemEquipped(ROBE_BOTTOMS) && carries(player, BALLAD);

const isInside = (player: Player, { y }: { y: number }): boolean => player.position.y > y;

/** The door is unlocked anew each time, after the quest as well (3023, t331 and t402). */
export const opensRobedDoor = async ({ player, object }: Pick<ObjectInteractionAction, 'player' | 'object'>): Promise<void> => {
    if (isInside(player, object)) {
        await passes(player, object);
        return;
    }
    if (!carries(player, ANCESTRAL_KEY)) {
        // UNVERIFIED (SE-B): the words to somebody without the key, which nobody recorded: ours, a door's own. A film or recording would settle them
        player.sendMessage('The door is locked.');
        return;
    }
    if (!isCladForShe(player) && !(isDone(player) && player.isItemEquipped(ROBE_TOP) && player.isItemEquipped(ROBE_BOTTOMS))) {
        await dialogue(
            [player],
            [
                text => "The ancestral key seems to fit the lock perfectly, but for some reason the doors still won't open.",
                player => [Mood.quiz, "That's odd. I wonder what I can have forgotten."],
            ],
        );
        return;
    }
    player.sendMessage('You use your ancestral key to unlock the doors.');
    reaches(player, Stage.robedDoorOpen);
    await passes(player, object);
};

const isOpened = (player: Player): boolean => {
    const { miningChannel, thievingChannel, rangingChannel } = stateOf(player);
    return miningChannel && thievingChannel && rangingChannel;
};

export const opensLakeDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (!isInside(player, object) && !isOpened(player) && !isDone(player)) {
        // UNVERIFIED (SE-B): what one hears at the lake's door before the water runs, as above
        player.sendMessage('The door is locked.');
        return;
    }
    await passes(player, object);
    reaches(player, Stage.atTheLake);
};
