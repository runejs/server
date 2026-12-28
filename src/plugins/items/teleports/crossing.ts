import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

const KARAMJAN_RUM = 'rs:karamjan_rum';

/** Takes over a landing, and says whether it has: the player is then somewhere else, and on their way from there. */
export type Detour = (landing: Position) => boolean;

const detours = new WeakMap<Player, Detour>();

/** What else no teleport carries over, by the content it belongs to: it takes it from the player, and tells them. */
const fragile = new Map<string, (player: Player) => void>();
export const setFragile = (name: string, breaks: (player: Player) => void): void => {
    fragile.set(name, breaks);
};
/** Breaks it: a teleport by magic, home or anywhere, and a spirit tree's. Rum has its own rule. */
export const breakFragile = (player: Player): void => fragile.forEach(breaks => breaks(player));

/** Has the player's next landing by teleport taken over by content that sends them somewhere else first. */
export const detourNextLanding = (player: Player, detour: Detour): void => {
    detours.set(player, detour);
};

/**
 * Lands a player who teleports: every teleport by magic arrives through here, so none carries over what does not survive
 * the crossing. False, and nothing broken, when an encounter keeps them from the tile.
 */
export const landByTeleport = (player: Player, landing: Position): boolean => {
    const detour = detours.get(player);
    detours.delete(player);
    if (!detour?.(landing) && !player.teleport(landing)) {
        return false;
    }
    breakRum(player);
    breakFragile(player);
    return true;
};

/**
 * Karamjan rum does not survive a teleport, which is why Pirate's Treasure has it smuggled off Karamja in a crate: "any
 * spell or teleport item" (OSRS wiki, Transcript:Pirate's Treasure), the teleport into one's own house among them (OSRS
 * recording 1653). All of it goes, with one line, as Lost City 377's p_telejump_safe has it, which its jewellery and levers
 * land by too.
 */
// UNVERIFIED (CQ-37): that a teleport worked on the player breaks it too: the wizards' curse to and from the essence mine and
// the depot, the Mage of Zamorak's, the Wilderness obelisks'. The transcript names spells and teleport items only. A
// recording of one with rum in the pack would settle it.
export const breakRum = (player: Player): void => {
    if (losesRum(player) > 0) {
        player.sendMessage('Your Karamjan rum gets broken and spilled.');
    }
};

/** Every bottle in the pack is gone, but those with a banana in them, which are other items. How many it was. */
export const losesRum = (player: Player): number => {
    const slots = player.inventory.findAll(gameId(KARAMJAN_RUM));
    if (slots.length > 0) {
        slots.forEach(slot => player.inventory.remove(slot, false));
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    }
    return slots.length;
};
