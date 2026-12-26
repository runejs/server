import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { DRAMEN_STAFF, QUEST_ID, Stage, stageOf } from './stages';

/**
 * The shed in Lumbridge Swamp and the ring in Zanaris that leads back to it. The player fades out and in again (human_fairy_vanish and
 * human_fairy_appear), and is there two ticks after the message, still half to be seen as they go: N1KQVyVwFyA (12 March 2013, 10:09),
 * _Vly6Ed2PlE (18 March 2013, 10:47) and ycZSArj7FPE (26 June 2013, 8:23) alike. OSRS records it slower and with lights now (capture
 * 3173, ticks 6703 to 6707); Lost City 377 has the spells' teleport. The door is heard and the crossing is not (SJXpaIaoze0, 13 March
 * 2013, 10:55 to 10:58), though OSRS now has a sound with it. The staff has to be worn.
 */
/** The shed's own door standing open, `zanarisdoor_open`: the planks of ycZSArj7FPE, 8:23, not the yellow house door Lost City hangs there. */
const DOOR_LEAF = 10363;
const THE_RING = new Position(2452, 4473, 0);
const OUTSIDE_THE_SHED = new Position(3201, 3169, 0);

const VANISH = 3265;
const APPEAR = 3266;
/** From the message, or the step onto the ring, to the fading; from there to the other side; and from there to the scroll. */
const Ticks = { TO_FADE: 1, AWAY: 1, TO_SCROLL: 3 } as const;

/** Fades the player out where they stand, and in again there. */
export const crossTo = async (player: Player, landing: Position): Promise<boolean> => {
    await player.delayManager.applyDelay(Ticks.TO_FADE);
    player.playAnimation(VANISH);
    await player.delayManager.applyDelay(Ticks.AWAY);
    if (!landByTeleport(player, landing.copy())) {
        return false;
    }
    player.playAnimation(APPEAR);
    return true;
};

export const openShedDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const leaving = onDoorAxis(player, object);
    await walkThroughDoor(player, object, DOOR_LEAF, leaving);
    if (leaving || !player.isItemEquipped(DRAMEN_STAFF)) {
        return;
    }
    player.sendMessage('The world starts to shimmer...');
    const arrived = await crossTo(player, THE_RING);
    if (arrived && stageOf(player) === Stage.staffMade) {
        await player.delayManager.applyDelay(Ticks.TO_SCROLL);
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

/**
 * Home by the ring, which takes the player to outside the shed.
 *
 * UNVERIFIED (CQ-84): that it asks for no staff, and that the way home looks as the way there does. The recorded player wears a staff,
 * no film shows the ring used, and Lost City 377 has none. A film of somebody leaving by it would settle both.
 */
export const useZanarisRing: objectInteractionActionHandler = async ({ player }) => {
    await crossTo(player, OUTSIDE_THE_SHED);
};
