import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldItem } from '@engine/world/items/world-item';
import { canLight } from './chance';
import { FIREMAKING_LOGS } from './data';
import { lightFire } from './light-fire';

/**
 * How many ticks of rubbing pass before the first roll can succeed.
 *
 * TODO (jameskmonger) reconsider this, is there a minimum tick count? The OSRS wiki implies that there isn't:
 *      https://oldschool.runescape.wiki/w/Firemaking#Success_chance
 */
const MINIMUM_ATTEMPT_TICKS = 10;
const ANIMATION_EVERY_TICKS = 12;
const SOUND_EVERY_TICKS = 4;
/**
 * Once the tinderbox catches, the player is held for this long before the fire is lit and they step aside.
 */
const CATCH_TICKS = 3;

/**
 * Rubs the tinderbox on a log on the ground until it catches, then lights the fire.
 *
 * Every tick rolls for success once the minimum has passed. The attempt is a weak script, so the player walking
 * off or starting something else ends it; once the tinderbox has caught the player is delayed and cannot.
 */
export const attemptToLight = async (player: Player, log: WorldItem): Promise<void> => {
    const logInfo = FIREMAKING_LOGS.find(l => l.logItem.gameId === log.itemId);
    if (!logInfo) {
        throw new Error(`Invalid firemaking log item id: ${log.itemId}`);
    }

    for (let tick = 0; ; tick++) {
        if (log.removed) {
            player.stopAnimation();
            return;
        }

        if (tick % ANIMATION_EVERY_TICKS === 0) {
            player.playAnimation(animationIds.lightingFire);
        }

        if (tick > MINIMUM_ATTEMPT_TICKS && canLight(logInfo.requiredLevel, player.skills.firemaking.level)) {
            break;
        }

        if (tick % SOUND_EVERY_TICKS === 0) {
            player.playSound(soundIds.lightingFire, 10, 0);
        }

        try {
            await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        } catch {
            player.stopAnimation();
            return;
        }
    }

    player.playSound(soundIds.fireLit, 7);
    await player.delayManager.applyDelay(CATCH_TICKS);
    lightFire(player, player.position, log, logInfo.experienceGained);
};
