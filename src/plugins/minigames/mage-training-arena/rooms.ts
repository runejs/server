import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { hasHat } from './hat';
import type { Kind } from './points';

/** One of the arena's four rooms, behind its portal in the entrance hall. */
export interface Room {
    kind: Kind;
    /** Its name as the line on coming in has it. */
    name: string;
    portal: string;
    /** The lowest level of the spell it is for (Jagex's manual, article 2334). */
    level: number;
    /** All of it. */
    areas: Area[];
    /** Where its exit portal puts one down in the hall, beside the way in (recorded, OSRS 1757). */
    out: Position;
    /** What belongs to it and is not carried out, whichever way one goes. */
    leaves: string[];
    /** Containers that would carry it out: what each is without it. */
    empties?: Record<string, string>;
    /** What one may not bring into it, and what that is called. */
    notWith?: { isOne: (itemId: number) => boolean; called: string };
    /** What one is warned of who would leave now, or nothing. */
    warnsOf?: (player: Player) => string | null;
    /** Has them in it: brings them to where they stand, and begins. */
    begin: (player: Player) => void;
    /** Whether they came in by its portal, and it goes on for them. */
    has: (player: Player) => boolean;
    /** Whether they were in it as their game ended, where that is not to be seen by the tile they were saved on. Asked once, as they come back. */
    wasIn?: (player: Player) => boolean;
    /** They are gone, or about to be. */
    end: (player: Player) => void;
    /** Writes their points on its strip along the top of the screen. */
    showPoints: (player: Player) => void;
    /** What dying in it costs, where it costs anything. */
    dies?: (player: Player) => void;
}

export const EXIT_PORTAL = 'rs:object/10782';

/**
 * Where one is who died or logged out in a room: "you will be teleported to the entrance" (2334).
 *
 * UNVERIFIED (MTA-2): which tile. Here it is the one inside the doorway. A recording of a login after a logout in a room would settle it.
 */
export const ENTRANCE = new Position(3363, 3300, 0);

const rooms: Room[] = [];
export const addRoom = (room: Room): void => {
    const known = rooms.findIndex(({ kind }) => kind === room.kind);
    rooms.splice(known === -1 ? rooms.length : known, known === -1 ? 0 : 1, room);
};
export const allRooms = (): readonly Room[] => rooms;

export const roomAt = (position: Position): Room | undefined => rooms.find(({ areas }) => areas.some(area => areaContains(area, position)));

/**
 * Whether the portal lets them through, which "you will need the Pizazz Progress Hat in your inventory or on your head" for (2334), and the
 * level for the spell of the room.
 *
 * "You cannot bring coins into the alchemist room, or you cannot bring bananas or peaches into the graveyard room" (2334), either.
 *
 * UNVERIFIED (MTA-3): the words of the refusals, which are ours: no source has any. A film or a recording of somebody refused would settle them.
 */
export const refusalOf = (player: Player, room: Room): string | null => {
    if (!hasHat(player)) {
        return `You need a Pizazz Progress Hat to enter the ${room.name}.`;
    }
    if (player.skills.getLevel('magic') < room.level) {
        return `You need a Magic level of ${room.level} to enter the ${room.name}.`;
    }
    if (room.notWith && player.inventory.items.some(item => item && room.notWith!.isOne(item.itemId))) {
        return `You can't take ${room.notWith.called} into the ${room.name}.`;
    }
    return null;
};

/** Takes from the player what belongs to the room. */
export const leaveThingsBehind = (player: Player, { leaves, empties = {} }: Room): void => {
    for (const [filled, empty] of Object.entries(empties)) {
        for (let slot = player.inventory.findIndex(filled); slot !== -1; slot = player.inventory.findIndex(filled)) {
            player.inventory.set(slot, { itemId: gameId(empty), amount: 1 });
        }
    }
    for (const thing of leaves) {
        while (player.removeFirstItem(thing) !== -1) {
            // The next one
        }
    }
};
