import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { onObstacle } from './obstacles';

/** Whether a script that holds the player may go on with them: something may strike whoever is held too, and the dead wake up far away. */
export const isWithUs = (player: Player): boolean => player.inWorld && !isDying(player);

/**
 * An obstacle that ends on this tile and nowhere in between: whoever is taken out of the world on the way stands there when they come back, and
 * nobody in the water or inside a rock. The dead are left where they fell.
 */
export const endsAt = async (player: Player, to: Position, crosses: () => Promise<void>, asTheyCome?: () => void): Promise<void> => {
    const arrives = evenIfTheyLeave(player, () => {
        if (isDying(player)) {
            return;
        }
        if (!player.position.equals(to)) {
            player.teleport(to.copy());
        }
        asTheyCome?.();
    });
    await onObstacle(player, crosses);
    arrives();
};
