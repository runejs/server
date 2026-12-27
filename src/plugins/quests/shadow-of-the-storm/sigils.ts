import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import type { Room } from './room';
import { SIGIL, Stage, isBetween, stateOf, update } from './stages';

/**
 * Denath's sigil on the floor of the throne room and Tanya's before the door, where they went from (572 t1179 and t1208). Whoever has not
 * picked one up finds it there again.
 *
 * UNVERIFIED (CQ-110 g): that it lies there again after the player has been away. No recording leaves one behind.
 */
const DENATHS = { x: 2720, y: 4900 };
const TANYAS = new Position(2722, 4905, 0);

type Whose = 'hasDenaths' | 'hasTanyas';

const watches = async (player: Player, whose: Whose, lies: WorldItem, isThere: () => boolean): Promise<void> => {
    while (!lies.removed && isThere() && activeWorld.playerOnline(player)) {
        await activeWorld.ticks(1);
    }
    if (lies.removed) {
        update(player, { [whose]: true });
    }
};

export const laysDenathsSigil = (room: Room): void => {
    if (!stateOf(room.player).hasDenaths) {
        void watches(room.player, 'hasDenaths', room.laySigil(DENATHS), () => room.isOpen);
    }
};

const tanyas = new WeakMap<Player, WorldItem>();

/** For whoever is below once she is dead. */
export const laysTanyasSigil = (player: Player): void => {
    const lies = tanyas.get(player);
    if ((lies && !lies.removed) || stateOf(player).hasTanyas || !isBetween(player, Stage.tanyaDead, Stage.eightAgain)) {
        return;
    }
    const sigil = player.personalInstance.spawnWorldItem({ itemId: gameId(SIGIL), amount: 1 }, TANYAS.copy(), { owner: player });
    tanyas.set(player, sigil);
    void watches(player, 'hasTanyas', sigil, () => true);
};
