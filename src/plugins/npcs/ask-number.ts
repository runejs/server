import type { Player } from '@engine/world/actor/player/player';
import { take } from 'rxjs/operators';

/** Asks the player for a number in the chatbox: null when they do something else instead. */
export const askNumber = async (player: Player): Promise<number | null> => {
    player.outgoingPackets.showNumberInputDialogue();
    return new Promise<number | null>(resolve => {
        const input = player.numericInputEvent.pipe(take(1)).subscribe(value => {
            interrupted.unsubscribe();
            resolve(value);
        });
        const interrupted = player.interrupted$.pipe(take(1)).subscribe(() => {
            input.unsubscribe();
            resolve(null);
        });
    });
};
