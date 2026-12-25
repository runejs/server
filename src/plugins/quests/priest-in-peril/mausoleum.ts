import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { closeTrapdoor, openTrapdoor } from '@plugins/objects/trapdoors/trapdoor.plugin';
import { stopAtBarrier } from './drezel-below';
import { BUCKET, COMPLETE, MURKY_WATER, Stage, stageOf, stateOf } from './stages';

/**
 * The mausoleum under the temple: its two gates, the well at the river's source, Drezel's holy barrier, and the trapdoor east of the
 * river that leads back down beside it. Lost City 377's gates.rs2, well.rs2 and holy_barrier.rs2; the crossing as OSRS records it.
 *
 * UNVERIFIED (CQ-77): that everything lets a player out from the east, whatever they have done: the gates from their far side, and
 * the barrier for one who came down the trapdoor before the quest took them there. Lost City locks the gates on both sides, and no
 * source has a player who comes that way; without this one who reached Morytania before the quest was here could not get home. A film
 * of somebody at the gates from the east would settle it.
 */
const GATE_OPEN = 3446;
const GRATE_OPEN = 'rs:sound/grate_open';

/** human_pickuptable: down to the well with the bucket. */
const FILL = 832;
const WELL_FILL = 'rs:sound/well_fill';

/** Beyond the barrier, on the river's east bank, and beside it below. */
const ON_THE_EAST_BANK = new Position(3423, 3485, 0);
const BESIDE_THE_BARRIER = new Position(3440, 9887, 0);

const TRAPDOOR_OPEN = 'rs:object/3433';
/** trapdoor_open and trapdoor_close: the first heard in OSRS recordings 102 and 1140. */
const TrapdoorSound = { OPEN: 91, CLOSE: 90 } as const;
/** human_pickupfloor. */
const CLIMB_DOWN = 827;

/**
 * A gate that lets nobody further in before a stage.
 *
 * UNVERIFIED (CQ-87): that the first opens to a player without the golden key, as in Lost City 377. The RuneScape wiki of 28 August 2006
 * has that key unlock it, though used on it it does nothing (Nhgp_fe9Ld4, 9:03). A film of somebody there without it would settle it.
 */
export const openGate =
    (from: number): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const goingIn = onDoorAxis(player, object);
        if (goingIn && stageOf(player) < from) {
            player.sendMessage('This door is locked shut.');
            return;
        }
        await walkThroughDoor(player, object, GATE_OPEN, goingIn, { sound: GRATE_OPEN });
    };

export const searchWell: objectInteractionActionHandler = async ({ player }) => {
    const water = stageOf(player) < COMPLETE ? 'filthy polluted water' : 'fresh water';
    const pace = stageOf(player) < COMPLETE ? 'slowly' : 'swiftly';
    await dialogue([player], [text => `You look down the well and see the ${water} of the River Salve moving ${pace} along.`]);
};

export const bucketOnWell: itemOnObjectActionHandler = ({ player }) => {
    const slot = player.inventory.findIndex(gameId(BUCKET));
    if (slot === -1) {
        return;
    }
    player.sendMessage('You fill the bucket from the well.');
    player.playAnimation(FILL);
    player.inventory.set(slot, { itemId: gameId(MURKY_WATER), amount: 1 });
    player.playSound(WELL_FILL);
};

/** The message and the move in one tick, without a movement or a sound (recordings 365 and 1637; GBVtthRFDoQ, 10:35). */
const passThrough = (player: Player): void => {
    player.teleport(ON_THE_EAST_BANK.copy());
    player.sendMessage('You pass through the holy barrier.');
};

export const passBarrier: objectInteractionActionHandler = async ({ player }) => {
    if (stateOf(player).warned || stageOf(player) < Stage.meetBelow) {
        passThrough(player);
        return;
    }
    await stopAtBarrier(player);
};

/**
 * UNVERIFIED (CQ-78): "The trapdoor opens..." and "You climb down through the trapdoor..." here: Lost City's, and on every film of the
 * trapdoor west of the river. OSRS says neither at this one today. A film of 2006 or 2007 of somebody going back would settle it.
 */
export const openEasternTrapdoor = openTrapdoor(TRAPDOOR_OPEN, TrapdoorSound.OPEN);
export const closeEasternTrapdoor = closeTrapdoor(TrapdoorSound.CLOSE);

export const climbDownEasternTrapdoor: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You climb down through the trapdoor...');
    player.playAnimation(CLIMB_DOWN);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.teleport(BESIDE_THE_BARRIER.copy());
};
