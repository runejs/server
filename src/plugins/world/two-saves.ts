import { randomUUID } from 'crypto';
import { itemIdentity } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { loadPlayerSave, playerExists, saveAlone } from '@engine/world/actor/player/player-data';
import { type SavedItem, UNMAPPED, type UnmappedItem, fromSavedItems, toSavedItems } from '@engine/world/actor/player/saved-items';
import { logger } from '@runejs/common';

/**
 * What changes hands between two players lies in two saves, and the server may stop, or a disk refuse, between the writing of the one and the other. Such an
 * exchange is made whole or not at all, in one unbroken turn of the server:
 *
 * 1. the first player is saved as they are after it, with its number, and how they were before it;
 * 2. the second is saved as they are after it, with its number. This is the write that decides;
 * 3. the first is saved without the number, and the second needs it no more.
 *
 * Whoever comes back with a number and a "before" in their save was the first, and the server stopped on the way: the second's save says whether the exchange
 * was made, and if not, they are as they were ({@link settleExchange}). The second then still has what was theirs, and there is nothing to settle for them.
 */
const MADE = 'exchangeMade';
const HEARD = 'exchangesHeard';

interface Made {
    id: string;
    with: string;
    before: Record<string, unknown>;
}
interface Heard {
    id: string;
    from: string;
}

/** Something of a player's own that an exchange may change: as it goes into a save, and back. */
export interface Part {
    read: (player: Player) => unknown;
    write: (player: Player, was: unknown) => void;
}

const inventory: Part = {
    read: player => toSavedItems(player.inventory.items, itemIdentity),
    write: (player, was) => {
        const unmapped: UnmappedItem[] = [];
        player.inventory.setAll(fromSavedItems(was as (SavedItem | null)[], 'inventory', itemIdentity, unmapped));
        if (unmapped.length) {
            player.savedMetadata[UNMAPPED] = [...(player.savedMetadata[UNMAPPED] ?? []), ...unmapped];
        }
    },
};
const parts = new Map<string, Part>([['inventory', inventory]]);

/** Has exchanges change something else than the inventories too, under a name of its own: the coins in a house, say. */
export const definePart = (name: string, part: Part): void => void parts.set(name, part);

const stateOf = (player: Player, names: string[]): Record<string, unknown> =>
    // As a save would have it: nothing in it changes with the player
    JSON.parse(JSON.stringify(Object.fromEntries(names.map(name => [name, parts.get(name)!.read(player)]))));
const putBack = (player: Player, before: Record<string, unknown>): void => {
    for (const [name, was] of Object.entries(before)) {
        const part = parts.get(name);
        if (part) {
            part.write(player, was);
        } else {
            logger.error(
                `${player.username}'s save has "${name}" from before an exchange, and nothing here knows what that is: ${JSON.stringify(was)}`,
            );
        }
    }
};

const heardBy = (savedMetadata: Record<string, any> | undefined): Heard[] => savedMetadata?.[HEARD] ?? [];
const setHeard = ({ savedMetadata }: Player, heard: Heard[]): void => {
    if (heard.length) {
        savedMetadata[HEARD] = heard;
    } else {
        delete savedMetadata[HEARD];
    }
};

/**
 * Has two players exchange something, both or neither, on the disk as in the world. `make` changes them, at once and without waiting; `names` are the parts it
 * may change. False when it could not be written down: then both are as they were before it, and are to be told.
 */
export const exchange = (first: Player, second: Player, make: () => void, names: string[] = ['inventory']): boolean => {
    if (first === second) {
        make();
        return true;
    }
    // What either has got of a third since the last save is in its place first: these two are saved alone from here on
    const saved = activeWorld.saveEverybody();
    if (!saved.has(first) || !saved.has(second)) {
        return false;
    }
    const id = randomUUID();
    const [before, theirs] = [first, second].map(player => stateOf(player, names));
    const undo = (): false => {
        putBack(first, before);
        putBack(second, theirs);
        delete first.savedMetadata[MADE];
        setHeard(
            second,
            heardBy(second.savedMetadata).filter(heard => heard.id !== id),
        );
        return false;
    };
    try {
        make();
    } catch (error) {
        undo();
        throw error;
    }
    first.savedMetadata[MADE] = { id, with: second.username, before } satisfies Made;
    if (!saveAlone(first)) {
        return undo();
    }
    setHeard(second, [...heardBy(second.savedMetadata), { id, from: first.username }]);
    if (!saveAlone(second)) {
        undo();
        // Should this fail too, what their save has says itself that the exchange was not made
        saveAlone(first);
        return false;
    }
    delete first.savedMetadata[MADE];
    if (saveAlone(first)) {
        setHeard(
            second,
            heardBy(second.savedMetadata).filter(heard => heard.id !== id),
        );
    }
    return true;
};

/** For one who comes into the world, before anything else is done with what they have: ends an exchange that the server stopped in the middle of. */
export const settleExchange = (player: Player): void => {
    const made: Made | undefined = player.savedMetadata[MADE];
    if (made) {
        delete player.savedMetadata[MADE];
        const other = loadPlayerSave(made.with);
        if (!other && playerExists(made.with)) {
            // Theirs is lost whole. Left as it is: the other way there might be two of everything
            logger.error(
                `${made.with}'s save cannot be read: ${player.username}'s exchange with them, ${made.id}, is taken to have been made.`,
            );
        } else if (!heardBy(other?.savedMetadata).some(({ id }) => id === made.id)) {
            putBack(player, made.before);
            logger.info(`${player.username} has back what was theirs: the server stopped in an exchange with ${made.with}.`);
        }
        player.save();
    }
    const heard = heardBy(player.savedMetadata);
    // Until the other's save no longer asks for it
    setHeard(
        player,
        heard.filter(({ id, from }) => (loadPlayerSave(from)?.savedMetadata?.[MADE] as Made | undefined)?.id === id),
    );
};
