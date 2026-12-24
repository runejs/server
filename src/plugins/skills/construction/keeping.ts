import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { takeItems } from '@plugins/travel/fare';
import * as data from '../../../../data/config/costumes.json';
import type { OwnedRoom } from './owned-house';
import { piecesOf } from './rooms';

/**
 * What a costume room keeps (Jagex's manual, article 2870, 5 November 2006): capes, costumes, armour and toys, each a line of a list; "to store a
 * costume set or a suit of armour you will need to have every element of it in your inventory". It lies in the room, in its owner's save with their pack,
 * so one write has it in the one or in the other.
 */
export interface Line {
    key: string;
    name: string;
    /** The item that is its picture. */
    picture: string;
    /** Any one of these will do, with every item of it: a cape with its hood, trimmed or not. */
    wholes: string[][];
}

/** A list that comes up as one: its title, and its lines. */
export interface Listing {
    title: string;
    lines: Line[];
}

/** What a piece of furniture has room for. */
export interface Store {
    listings: Listing[];
    /** The lines of which only so many may be kept at once. */
    limited: { lines: Line[]; most: number };
}

const { fancy_dress_box, armour_case, magic_wardrobe, toy_box, cape_rack, capes_of_accomplishment } = data as unknown as Record<
    string,
    Line[]
>;
const treasure = [data.treasure_chest_1, data.treasure_chest_2, data.treasure_chest_3] as Line[][];
const TREASURE_TITLES = ['Low-level Treasure Trail rewards', 'Medium-level Treasure Trail rewards', 'High-level Treasure Trail rewards'];
const ALL = Number.POSITIVE_INFINITY;

const holding =
    (title: string, lines: Line[]) =>
    (most: number): Store => ({ listings: [{ title, lines }], limited: { lines, most } });

/**
 * By the spot, what each of its pieces has room for, the least first.
 *
 * UNVERIFIED (MF-133): the titles are 2009scape's. A film of 2006-07 of each screen would settle them.
 */
export const STORES: Record<string, Store[]> = {
    fancy_dress_box: [2, 4, ALL].map(holding('Fancy dress box', fancy_dress_box)),
    armour_case: [2, 4, ALL].map(holding('Armour case', armour_case)),
    magic_wardrobe: [1, 2, 3, 4, 5, 6, ALL].map(holding('Magic wardrobe', magic_wardrobe)),
    toy_box: [ALL, ALL, ALL].map(holding('Toy box', toy_box)),
    treasure_chest: treasure.map((_, level) => ({
        listings: treasure.slice(0, level + 1).map((lines, at) => ({ title: TREASURE_TITLES[at], lines })),
        limited: { lines: [], most: ALL },
    })),
    cape_rack: [0, 1, 5, 10, ALL, ALL].map(most => ({
        listings: [{ title: 'Cape rack', lines: most > 0 ? [...cape_rack, ...capes_of_accomplishment] : cape_rack }],
        limited: { lines: capes_of_accomplishment, most },
    })),
};

/** What the piece on a spot has room for. */
export const storeOf = (room: OwnedRoom, spot: string): Store | undefined => {
    const place = piecesOf(room.kind, spot).findIndex(({ key }) => key === room.pieces[spot]);
    return STORES[spot]?.[place];
};

export const isKept = ({ kept }: OwnedRoom, spot: string, { key }: Line): boolean => kept?.[spot]?.[key] !== undefined;

/**
 * UNVERIFIED (MF-133): the lines of taking, putting and a full box are 2009scape's, that of a set which is not whole is ours. A film of 2006-07 of a set
 * put away and taken out would settle them.
 */
const Lines = {
    taken: 'You take the item from the box.',
    put: 'You put the item into the box.',
    full: 'You cannot store any more items in this container.',
    notWhole: "You don't have every part of that in your inventory.",
    // As the bank's (film: Zv7Wh3TIDOc, 21 October 2006, 0:25)
    noSpace: "You don't have enough inventory space.",
};

/** Takes a line's items out if they are kept, or puts them away if the player has them: what is said of it. */
export const move = (player: Player, room: OwnedRoom, spot: string, line: Line): string => {
    const inIt = room.kept?.[spot]?.[line.key];
    if (inIt) {
        if (player.inventory.getOpenSlotCount() < inIt.length) {
            return Lines.noSpace;
        }
        delete room.kept![spot][line.key];
        inIt.forEach(item => void player.giveItem(item));
        return Lines.taken;
    }
    const { lines, most } = storeOf(room, spot)!.limited;
    if (lines.includes(line) && lines.filter(one => isKept(room, spot, one)).length >= most) {
        return Lines.full;
    }
    const whole = line.wholes.find(items => items.every(item => player.inventory.has(gameId(item))));
    if (!whole) {
        return Lines.notWhole;
    }
    whole.forEach(item => takeItems(player, gameId(item), 1));
    room.kept ??= {};
    room.kept[spot] = { ...room.kept[spot], [line.key]: whole };
    return Lines.put;
};
