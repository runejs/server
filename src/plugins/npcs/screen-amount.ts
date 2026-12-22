import type { Player } from '@engine/world/actor/player/player';
import type { ParentWidget } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
import { take } from 'rxjs/operators';

/**
 * The amount a trader's screen button asks for, read from its own text in the cache ("Buy 5", "Tan X", "Buy All", the
 * amount in orange), as the chatbox makers' links are: X asks the player for the number, and All is as many as there are.
 * Null when the player gives no number.
 */
export const screenAmount = async (player: Player, widgetId: number, buttonId: number): Promise<number | null> => {
    const button = (filestore.widgetStore.decodeWidget(widgetId) as ParentWidget).children[buttonId] as { hintText?: string };
    const amount = (button.hintText ?? '').replace(/@\w+@/g, '').split(' ').pop() ?? '';
    if (amount === 'All') {
        return Number.POSITIVE_INFINITY;
    }
    if (amount !== 'X') {
        return Number(amount);
    }
    player.outgoingPackets.showNumberInputDialogue();
    const asked = await new Promise<number | null>(resolve => {
        const input = player.numericInputEvent.pipe(take(1)).subscribe(value => {
            interrupted.unsubscribe();
            resolve(value);
        });
        const interrupted = player.interrupted$.pipe(take(1)).subscribe(() => {
            input.unsubscribe();
            resolve(null);
        });
    });
    return asked !== null && asked > 0 ? asked : null;
};
