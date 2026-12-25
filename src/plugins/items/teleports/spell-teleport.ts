import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { depart } from '@plugins/combat/core/departure';
import { landByTeleport } from './crossing';

const TELEPORT_GRAPHIC_HEIGHT = 92;
const ARRIVE_AT = 3;

export const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/**
 * The standard spells' teleport (sound 200, 714, 111 at height 92, landing three ticks on), as teleport items work it too: recorded for the
 * ring of dueling, the games necklace and the skull sceptre. False when the player is gone before they land.
 *
 * UNVERIFIED (MT-65): that the caster alone hears a teleport (Lost City 377). OSRS sends it to everybody within five tiles; a film
 * on which somebody else teleports close by, with the game's own sound, would settle it.
 */
export const teleportAsSpell = async (player: Player, landing: Position): Promise<boolean> => {
    player.playSound(soundIds.teleport);
    player.playAnimation(animationIds.teleport);
    player.playGraphics({ id: gfxIds.teleport, delay: 0, height: TELEPORT_GRAPHIC_HEIGHT });
    // Held until they land; counted in world ticks, as a choice is handled before its tick's queue runs
    const arrived = depart(player);
    player.delayManager.applyDelay(ARRIVE_AT + 1).catch(() => undefined);
    await schedule(ARRIVE_AT);
    if (!isOnline(player)) {
        return false;
    }
    landByTeleport(player, landing);
    arrived();
    player.playAnimation(animationIds.reset);
    return true;
};
