import type { InteractionRequest, InteractionTarget } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import { type UnhandledAction, reportUnhandled } from './unhandled';

export const NOTHING_INTERESTING = 'Nothing interesting happens.';

const walks = new WeakSet<InteractionRequest>();

/** Whether a walk is only to be told that nothing comes of it: no answer to a click, for whoever asks if there is one. */
export const endsInNothing = (request: InteractionRequest): boolean => walks.has(request);

/**
 * What a click on something in the world comes to when nothing answers it. The player goes there first, as for any other, and is
 * told on arrival: at once when they are there already, and a tick after their last step otherwise, at a person as at a thing. One
 * who cannot get there is told that instead ("I can't reach that!"), and one who turns to something else on the way nothing.
 *
 * Recorded in OSRS: on a thing at once 17 times of 17 and a tick after the last step 7 of 7 (331 t14611, 469 t5827), at a person 13 of 13
 * and 4 of 4 (1846 t9272). Lost City 377's engine says it within reach only as well (Player.ts, defaultOp). The catalogue has
 * the click at once: it was tried, wherever it ends.
 */
export const nothingInteresting = (player: Player, target: InteractionTarget, tried: UnhandledAction): void => {
    reportUnhandled(player, tried);
    const walk: InteractionRequest = { target, arriveDelay: true, run: () => void player.sendMessage(NOTHING_INTERESTING) };
    walks.add(walk);
    player.interact(walk);
};

/**
 * The same for one who has gone there already, to somebody whose every hook let the next answer and none did: at once, or a tick after
 * the step that brought them.
 */
export const nothingCameOfIt = async (player: Player, tried: UnhandledAction): Promise<void> => {
    reportUnhandled(player, tried);
    if (player.interaction.movedSince(player.tickQueue.currentTick - 1)) {
        await player.delayManager.applyDelay(1);
    }
    player.sendMessage(NOTHING_INTERESTING);
};
