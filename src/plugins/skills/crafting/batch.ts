import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';

/** Ticks from the choice to the first piece, and between pieces after it (recorded, see `makeInBatches`). */
export const FIRST_PIECE_TICKS = 2;
export const PIECE_TICKS = 3;

/**
 * A batch starts from the player's input (a click on a screen or a chatbox, an amount typed), which the game takes at
 * the start of its cycle, before the player's turn: that turn counts down a tick the queue has just been asked for,
 * as DelayManager.scriptDelay holds an input-run p_delay one tick more. The first countdown asks for one more so the
 * first piece lands FIRST_PIECE_TICKS after the choice; the later ones are asked for in the player's turn.
 */
const INPUT_TURN = 1;

export interface Batch {
    /** Ticks from the choice to the first piece, where the work's own rhythm differs from FIRST_PIECE_TICKS. */
    firstPieceTicks?: number;
    /** Whether a piece can be made now, saying why not (the level, the materials). */
    ready: () => boolean;
    /** The work starting: its animation and, where it has one, its sound. */
    start: () => void;
    /** The piece made: materials taken, product given, XP and message. False when it could not be. */
    make: () => boolean;
}

/**
 * A batch of pieces at the rhythm OSRS recordings show for glassblowing, leather, dragonhide and the potter's wheel:
 * the animation (and sound) on the tick the player chooses, the first piece two ticks later, then a piece every
 * three ticks, each piece's tick starting the next one's animation; nothing starts after the last
 * (agility/cap1846 t2423-2473, cap1862 t4863-4877, cap1757 t8428-8433). A walk or anything else that interrupts
 * the player ends it.
 */
export const makeInBatches = async (player: Player, amount: number, batch: Batch): Promise<void> => {
    for (let made = 0; made < amount; made++) {
        if (!batch.ready()) {
            return;
        }
        batch.start();
        try {
            await player.tickQueue.requestTicks({
                ticks: made === 0 ? (batch.firstPieceTicks ?? FIRST_PIECE_TICKS) + INPUT_TURN : PIECE_TICKS,
                type: QueueType.WEAK,
            });
        } catch {
            return;
        }
        if (!batch.make()) {
            return;
        }
    }
};
