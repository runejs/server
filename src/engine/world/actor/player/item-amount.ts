import type { Player } from '@engine/world/actor/player/player';
import { merge, take } from 'rxjs';

/** The most of one item a stack can hold, as the client's int: what an "All" option asks for. */
export const MAX_STACK = 2 ** 31 - 1;

/** How many an item option ("Deposit 5", "Offer All") moves; null is X, as many as the player types. */
const AMOUNTS: Readonly<Record<string, number | null>> = { '1': 1, '5': 5, '10': 10, all: MAX_STACK, x: null };

/** Asks the player for a number in the chatbox ("Enter amount:"); null when they do something else first, or type 0. */
export const askAmount = (player: Player): Promise<number | null> =>
    new Promise(resolve => {
        merge(player.numericInputEvent, player.interrupted$)
            .pipe(take(1))
            .subscribe(answer => resolve(typeof answer === 'number' && answer > 0 ? answer : null));
        player.outgoingPackets.showNumberInputDialogue();
    });

/** The options of a screen that moves items by the amount, for its hook: `deposit` gives deposit-1 up to deposit-x. */
export const amountOptions = (verb: string): string[] => Object.keys(AMOUNTS).map(amount => `${verb}-${amount}`);

/**
 * Calls `then` with the amount an item option means, asking the player for it on X. The question is dropped, and
 * nothing moved, when they do something else first (close the screen, walk, choose another option) or type 0.
 */
export const withItemAmount = (player: Player, option: string, then: (amount: number) => void): void => {
    const amount = AMOUNTS[option.slice(option.lastIndexOf('-') + 1)];
    if (amount === undefined) {
        throw new Error(`No amount in the item option "${option}"`);
    }
    if (amount !== null) {
        then(amount);
        return;
    }
    merge(player.numericInputEvent, player.interrupted$)
        .pipe(take(1))
        .subscribe(answer => {
            if (typeof answer === 'number' && answer > 0) {
                then(answer);
            }
        });
    player.outgoingPackets.showNumberInputDialogue();
};
