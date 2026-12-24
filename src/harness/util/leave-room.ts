import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import type { Lockstep } from '../time';

/** Out of the random event's room a failed test left the player in, by the way that is always open: dying there costs nothing. */
export const leaveRoom = async (player: Player, time: Lockstep): Promise<void> => {
    for (let tries = 0; tries < 3 && player.instance !== activeWorld.globalInstance; tries++) {
        dealDamage(player, { damage: 99 });
        await time.advance(15);
    }
};
