import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';

/** How long a drop lies there: Lost City's ^lootdrop_duration, and OSRS's (458 recorded). What a player drops lies 300. */
export const LOOT_LIES_TICKS = 200;

/** One of an item where the NPC died, the killer's to take, outside its drop table: for what only some leave with. */
export const dropFor = (npc: Npc, killer: Player, itemKey: string): void => {
    npc.instance.spawnWorldItem({ itemId: gameId(itemKey), amount: 1 }, npc.position.clone(), { owner: killer, expires: LOOT_LIES_TICKS });
};

/** Carried, worn or banked. */
export const ownsAny = (player: Player, itemKey: string): boolean => player.hasItemOnPerson(itemKey) || player.bank.has(itemKey);
