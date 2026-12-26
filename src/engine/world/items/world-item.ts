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
    /** Whose alone it is, until everybody sees it. */
    owner?: Player;
    /** Who it came from, for as long as it lies there. */
    droppedBy?: Player;
    expires?: number;
    respawns?: number;
    removed?: boolean;
    /** Called as somebody has it in their pack, by hand or by spell. */
    onTaken?: (by: Player) => void;
    instance: WorldInstance;
};
