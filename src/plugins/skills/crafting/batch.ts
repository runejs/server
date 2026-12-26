import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';

/**
 * Ticks from the choice to the first piece, and between pieces after it (recorded, see `makeInBatches`). A batch
 * starts from the player's input (a click on a screen or a chatbox, an amount typed), and its first wait counts from
 * the tick the choice is played in (TickQueue.startTickForRequest).
 */
export const FIRST_PIECE_TICKS = 2;
export const PIECE_TICKS = 3;

export interface Batch {
    /** Ticks from the choice to the first piece, where the work's own rhythm differs from FIRST_PIECE_TICKS. */
    firstPieceTicks?: number;
    /** Whether a piece can be made now, saying why not (the level, the materials). */
    ready: () => boolean;
    /** The work starting: its animation and, where it has one, its sound. */
    start: () => void;
    /** The piece made: materials taken, product given, XP and message. False when it could not be. */
    make: () => boolean;
    /** What is said when no more can be made of the number asked for, after at least one was. */
    ranOut?: () => void;
}

/**
 * A batch of pieces at the rhythm OSRS recordings show for glassblowing, leather, dragonhide, the potter's wheel and
 * Fletching's cuts: the animation (and sound) on the tick the player chooses, the first piece two ticks later, then a
 * piece every three ticks, each piece's tick starting the next one's animation; nothing starts after the last
 * (agility/cap1846 t2423-2473, cap1862 t4863-4877, cap1757 t8428-8433; Fletching: dialogue/cap1140 t16799-16804).
 * A walk or anything else that interrupts the player ends it; a level gained does not, but has it wait (QueueType.BATCH).
 */
export const makeInBatches = async (player: Player, amount: number, batch: Batch): Promise<void> => {
    for (let made = 0; made < amount; made++) {
        if (!batch.ready()) {
            if (made > 0) {
                batch.ranOut?.();
            }
            return;
        }
        batch.start();
        try {
            await player.tickQueue.requestTicks({
                ticks: made === 0 ? (batch.firstPieceTicks ?? FIRST_PIECE_TICKS) : PIECE_TICKS,
                type: QueueType.BATCH,
            });
        } catch {
            return;
        }
        if (!batch.make()) {
            return;
        }
    }
};
