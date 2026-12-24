import type { Player } from '@engine/world/actor/player/player';
import { map, merge, take } from 'rxjs';

/**
 * Asks the player for a name in the chatbox ("Enter name:"): in lower case, with an underscore for a space, as the client sends it; null when they do
 * something else first (walk, click something, close it).
 */
export const askName = (player: Player): Promise<string | null> =>
    new Promise(resolve => {
        const dropped = player.interrupted$.pipe(map(() => null));
        merge(player.nameInputEvent, dropped).pipe(take(1)).subscribe(resolve);
        player.outgoingPackets.showTextInputDialogue();
    });
