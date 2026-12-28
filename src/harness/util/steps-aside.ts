import type { Player } from '@engine/world/actor/player/player';
import { freeTileAround } from '@plugins/combat/core/squares';

/**
 * As a script next holds the player for a moment, they come to stand a tile further on: for what is said or given to them after such a wait all the
 * same (waitsBeside in plugins/quests/waits-there.ts).
 */
export const stepsAsideAsHeld = (player: Player): void => {
    const holds = player.delayManager.scriptDelay.bind(player.delayManager);
    const spy = jest.spyOn(player.delayManager, 'scriptDelay').mockImplementationOnce(ticks => {
        spy.mockRestore();
        const held = holds(ticks);
        const aside = freeTileAround(player, player.position, 1, 1);
        if (!aside) {
            throw new Error(`Nowhere to step aside from ${player.position.x},${player.position.y}`);
        }
        player.teleport(aside);
        return held;
    });
};
