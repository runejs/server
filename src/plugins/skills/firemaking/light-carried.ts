import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { attemptToLight } from './light-attempt';
import { canLightFireAt } from './light-fire';
import type { Burnable } from './types';

export const TINDERBOX = 'rs:tinderbox';
/** Lost City's ^lootdrop_duration: how long dropped logs lie. */
const DROPPED_TICKS = 200;

/** Lost City's checks, in its order: the level, the tile, the tinderbox. Says why not. */
export const mayLight = (player: Player, burnable: Burnable, tile: Position): boolean => {
    if (player.skills.getLevel('firemaking') < burnable.requiredLevel) {
        player.sendMessage(`You need a Firemaking level of ${burnable.requiredLevel} to burn ${burnable.logItem.name}.`);
        return false;
    }
    if (!canLightFireAt(player, tile)) {
        player.sendMessage("You can't light a fire here.");
        return false;
    }
    if (!player.inventory.has(gameId(TINDERBOX))) {
        player.sendMessage('You need a tinderbox to light a fire.');
        return false;
    }
    return true;
};

/** Something carried is dropped where the player stands, and lit there: logs, and whatever else burns (Lost City's light_logs_inv). */
export const lightWhereTheyStand = (player: Player, slot: number, burnable: Burnable): void => {
    const item = player.inventory.items[slot];
    if (!item) {
        return;
    }
    player.removeItem(slot);
    void attemptToLight(player, player.instance.spawnWorldItem(item, player.position, { owner: player, expires: DROPPED_TICKS }), burnable);
};
