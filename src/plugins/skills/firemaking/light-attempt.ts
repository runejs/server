import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { burnItsOwnWay, lightFire, stepOffTheLogs } from './light-fire';
import type { Burnable } from './types';

/** human_createfire, with tinderbox_strike: each attempt at the logs. */
const CREATE_FIRE = 733;
/**
 * The sound OSRS hangs on that very movement: its `flint` (2597) is this one to the bit, under another number.
 *
 * UNVERIFIED (MT-64): that it comes once and as the movement begins, which is Lost City 377's; OSRS has it at each of the movement's two
 * strokes, since it hangs sounds on movements (2013). A film of 2006 with its sound would settle it.
 */
const TINDERBOX_STRIKE = 'rs:sound/tinderbox_strike';
/** Lost City's stat_random(firemaking, 64, 512). */
const ROLL_LOW = 64;
const ROLL_HIGH = 512;
/** The first roll three ticks after the first attempt, then one every four; the next logs no sooner than four after. */
const FIRST_ROLL_TICKS = 3;
const ROLL_EVERY_TICKS = 4;

/**
 * Lost City's %action_delay: the world tick the player's next roll falls on. A player who lights the next logs before it
 * comes rolls on it without a new attempt ("the fire will start burning before the player even attempts to light it").
 */
const nextRoll = new WeakMap<Player, number>();

const strike = (player: Player): void => {
    player.playAnimation(CREATE_FIRE);
    player.playSound(TINDERBOX_STRIKE);
};

/** One tick, or false when the player walks off or starts something else. */
const tick = async (player: Player): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/**
 * Lost City 377's light_logs: an attempt at logs on the ground, rolling until they catch, the logs are gone, or the
 * player does something else. On a catch the player steps off; a tick on the fire is lit and the XP comes (660 fires recorded).
 */
export const attemptToLight = async (player: Player, log: WorldItem, burnable: Burnable): Promise<void> => {
    const tile = new Position(log.position.x, log.position.y, log.position.level);
    if ((nextRoll.get(player) ?? -1) < activeWorld.currentTick) {
        strike(player);
        player.sendMessage(`You attempt to light the ${burnable.burnsAs?.name ?? 'logs'}.`);
        nextRoll.set(player, activeWorld.currentTick + FIRST_ROLL_TICKS);
    }
    for (;;) {
        while (activeWorld.currentTick < nextRoll.get(player)!) {
            if (!(await tick(player))) {
                return;
            }
        }
        if (log.removed) {
            player.playAnimation(null);
            return;
        }
        nextRoll.set(player, activeWorld.currentTick + ROLL_EVERY_TICKS);
        if (burnable.colouredFire !== undefined || statRandom(player.skills.getLevel('firemaking'), ROLL_LOW, ROLL_HIGH)) {
            break;
        }
        strike(player);
    }
    player.instance.despawnWorldItem(log);
    stepOffTheLogs(player);
    await activeWorld.ticks(1);
    player.skills.addExp('firemaking', burnable.experienceGained);
    if (burnable.burnsAs) {
        burnItsOwnWay(player, tile, burnable.burnsAs);
    } else {
        lightFire(player, tile, burnable.colouredFire);
    }
};
