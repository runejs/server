import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { drainCurrentStat } from '@plugins/combat/core/effects';
import { ThievingSound, thievingLevel } from './thieving';

/**
 * A lock that is worked at by itself, try after try, until it gives or the player does something else: the H.A.M.
 * hideout's trapdoor and jail door, and the cells of Port Sarim's jail. Jagex calls one's code a copy of another's with other
 * numbers (Mod Ash, on the OSRS wiki's Door (H.A.M. Hideout Jail)); the ticks and sounds are recorded at the hideout.
 */

export type Chance = readonly [low: number, high: number];
/** The odds of each try, the last standing for every one after it. A new click on the lock starts over. */
export interface Odds {
    byHand: readonly Chance[];
    withLockpick: readonly Chance[];
}

/** For a try that fails: the OSRS wiki has it for the jail door. */
const FAILURE_XP = 0.5;
/** One failure in this many numbs the fingers: a Thieving level gone until it wears back (the RuneScape wiki's 20%). */
const NUMB_ONE_IN = 5;
/** From the hand going to the lock to how the try ends, at the H.A.M. hideout. */
const TRY_TICKS = 6;

export const wait = (player: Player, ticks: number): Promise<void> => player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });

/** What a try's roll is, after this many failures. */
export const chanceOf = ({ byHand, withLockpick }: Odds, lockpick: boolean, failures: number): Chance => {
    const tries = lockpick ? withLockpick : byHand;
    return tries[Math.min(failures, tries.length - 1)];
};

const failed = (player: Player): void => {
    player.playSound(ThievingSound.PICK);
    player.skills.addExp('thieving', FAILURE_XP);
    if (randomBetween(1, NUMB_ONE_IN) === 1) {
        player.sendMessage('You fail to pick the lock - your fingers get numb from fumbling with the lock.');
        drainCurrentStat(player, 'thieving', 1, 0);
    }
};

interface Lock {
    odds: Odds;
    tryTicks?: number;
    attempt: string;
    success: string;
    /** The hand going to the lock, and coming away from it at the end of a try. */
    reach(): void;
    letGo(): void;
}

/** Tries the lock until it gives, from the hand going to it: false if the player left off, walking away or clicking elsewhere. */
export const workLock = async (player: Player, { odds, tryTicks = TRY_TICKS, attempt, success, reach, letGo }: Lock): Promise<boolean> => {
    try {
        for (let failures = 0; ; failures++) {
            reach();
            player.playSound(ThievingSound.LOCKED);
            await wait(player, tryTicks);
            player.sendMessage(attempt);
            letGo();
            const [low, high] = chanceOf(odds, player.hasItemInInventory('rs:lockpick'), failures);
            if (statRandom(thievingLevel(player), low, high)) {
                break;
            }
            failed(player);
            await wait(player, 1);
        }
    } catch {
        return false;
    }
    player.sendMessage(success);
    player.playSound(ThievingSound.LOCKED);
    return true;
};
