import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { DRAMEN_STAFF, QUEST_ID, Stage, stageOf } from './stages';

/**
 * The shed in Lumbridge Swamp and the ring in Zanaris that leads back to it, as OSRS records both ways (capture 3173, ticks 6702 to
 * 6716): the player fades out and in again (human_fairy_vanish and human_fairy_appear, which is what ycZSArj7FPE shows at 8:23), where
 * Lost City 377 has the spells' teleport. The staff has to be worn.
 */
const DOOR_LEAF = 1532;
const THE_RING = new Position(2452, 4473, 0);
const OUTSIDE_THE_SHED = new Position(3201, 3169, 0);

const VANISH = { id: 3265, delay: 30 };
const APPEAR = 3266;
const FAIRY_LIGHTS = { id: 569, delay: 0, height: 0 };
const FAIRY_TELEPORT = 'rs:sound/ft_fairy_teleport';
/** From the message, or the step onto the ring, to the fading; from there to the other side; and until the player stands plainly. */
const Ticks = { TO_FADE: 1, AWAY: 3, TO_STAND: 1 } as const;
/** The scroll comes some 1.5 seconds after the player does (ycZSArj7FPE, 8:24). */
const SCROLL_TICKS = 1;

const crossTo = async (player: Player, landing: Position): Promise<boolean> => {
    await player.delayManager.applyDelay(Ticks.TO_FADE);
    player.playAnimation(VANISH);
    player.playGraphics(FAIRY_LIGHTS);
    player.playSound(FAIRY_TELEPORT);
    await player.delayManager.applyDelay(Ticks.AWAY);
    if (!landByTeleport(player, landing.copy())) {
        return false;
    }
    player.playAnimation(APPEAR);
    await player.delayManager.applyDelay(Ticks.TO_STAND);
    player.playAnimation(null);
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
        await player.delayManager.applyDelay(SCROLL_TICKS);
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

/**
 * Home by the ring, which takes the player to outside the shed.
 *
 * UNVERIFIED (CQ-84): that it asks for no staff. The recorded player wears one, and Lost City 377 has no ring here. A film of somebody
 * leaving without it would settle it.
 */
export const useZanarisRing: objectInteractionActionHandler = async ({ player }) => {
    await crossTo(player, OUTSIDE_THE_SHED);
};
