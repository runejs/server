import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import type { ItemData } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';

export type WorldItem = {
    itemId: number;
    amount: number;
    /** What the stack carries, as it lay in the pack it was dropped from. */
    data?: ItemData;
    position: Position;
    owner?: Player;
    expires?: number;
    respawns?: number;
    removed?: boolean;
    instance: WorldInstance;
};
