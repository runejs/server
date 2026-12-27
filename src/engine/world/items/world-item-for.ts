import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { WorldItem } from './world-item';

/**
 * The item of an id lying on a tile that a player can see: one that is everybody's, their own, or one of the things only
 * they see. Another's drop that is still that player's alone is passed over, for the same item may lie under it.
 */
export const worldItemFor = (player: Player, position: Position, itemId: number): WorldItem | null => {
    for (const instance of [player.instance, player.personalInstance]) {
        const lying = instance.getInstancedChunk(position)?.mods?.get(position.key)?.worldItems ?? [];
        const theirs = lying.find(item => item.itemId === itemId && !item.removed && (!item.owner || item.owner.isSamePerson(player)));
        if (theirs) {
            return theirs;
        }
    }
    return null;
};
