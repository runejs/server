import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/**
 * Drops that are made as they land, because what drops, or whether anything does, depends on the killer: an NPC's drop table names the
 * maker (`{ "maker": "rs:clue_scroll_easy", "frequency": "1/128" }`), and the content that owns it says what it is.
 */

/** What lands for this killer, or null for nothing. */
export type DropMaker = (killer: Player) => Item | null;

const makers = new Map<string, DropMaker>();

export const setDropMaker = (name: string, maker: DropMaker): void => {
    makers.set(name, maker);
};

export const dropMaker = (name: string): DropMaker | undefined => makers.get(name);
