import type { ItemOnItemActionHook, itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnWorldItemActionHook } from '@engine/action/pipe/item-on-world-item.action';
import type { SpawnedItemInteractionHook } from '@engine/action/pipe/spawned-item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { FIREMAKING_LOGS } from './data';
import { attemptToLight } from './light-attempt';
import { canLightFireAt } from './light-fire';
import type { Burnable } from './types';

/**
 * Firemaking, as Lost City 377's skill_firemaking has it where the OSRS recordings are silent (review firemaking
 * checklist): a tinderbox on logs in the inventory drops them and lights them where the player stands; logs on the
 * ground are lit by their Light option or a tinderbox used on them.
 */

const TINDERBOX = 'rs:tinderbox';
/** Lost City's ^lootdrop_duration: how long dropped logs lie. */
const DROPPED_TICKS = 200;

const burnableOf = (itemId: number): Burnable | undefined => FIREMAKING_LOGS.find(log => log.logItem.gameId === itemId);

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

/** A tinderbox on logs in the inventory: dropped where the player stands, then lit (Lost City's light_logs_inv). */
const tinderboxOnLogs: itemOnItemActionHandler = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }) => {
    const logsUsed = usedItem.itemId !== gameId(TINDERBOX);
    const log = logsUsed ? usedItem : usedWithItem;
    const burnable = burnableOf(log.itemId);
    if (!burnable || !mayLight(player, burnable, player.position)) {
        return;
    }
    lightWhereTheyStand(player, logsUsed ? usedSlot : usedWithSlot, burnable);
};

/** Logs on the ground: Light, or a tinderbox used on them (Lost City's light_logs_ground). */
const lightGroundLogs = (player: Player, log: WorldItem): void => {
    const burnable = burnableOf(log.itemId);
    if (!burnable || !mayLight(player, burnable, new Position(log.position.x, log.position.y, log.position.level))) {
        return;
    }
    void attemptToLight(player, log, burnable);
};

const logIds = FIREMAKING_LOGS.map(log => log.logItem.gameId);

export default {
    pluginId: 'rs:firemaking',
    hooks: [
        {
            type: 'item_on_item',
            items: logIds.map(log => ({ item1: gameId(TINDERBOX), item2: log })),
            handler: tinderboxOnLogs,
        } as ItemOnItemActionHook,
        {
            type: 'item_on_world_item',
            items: logIds.map(log => ({ item: gameId(TINDERBOX), worldItem: log })),
            handler: ({ player, usedWithItem }) => lightGroundLogs(player, usedWithItem),
        } as ItemOnWorldItemActionHook,
        {
            type: 'spawned_item_interaction',
            itemIds: logIds,
            options: 'light',
            walkTo: true,
            handler: ({ player, worldItem }) => lightGroundLogs(player, worldItem),
        } as SpawnedItemInteractionHook,
    ],
};
