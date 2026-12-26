import { MinimapState } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { Home, homeOf } from './home';
import { type OwnedHouse, houseOf, kindOf } from './owned-house';
import { spotOf } from './rooms';
import { styles } from './styles';

/**
 * Into a house and out of it, and the loading picture as it is put together: "There's no place like home...". The steps are recorded (OSRS, cap75 ticks
 * 13427 to 13447, cap1102 ticks 10797 to 10814): the picture, the jingle and no map in the click's tick, the house in the next, and in the one after that
 * the picture is gone; out again in the click's own tick.
 */
const LOADING = 399;
/** poh_teleport, on the way in and on the way out. */
export const TELEPORT_SOUND = 'rs:sound/poh_teleport';
/**
 * The towns with a portal, by its object in the 435's map, and where a player comes out who did not go in by it: before the
 * middle of its front, as recorded at Brimhaven (cap75).
 */
interface Town {
    name: string;
    /** The Construction level it takes, and what the estate agent asks to move a house there (Jagex's manual, article 2557, 28 August 2006). */
    needs: number;
    cost: number;
    portal: number;
    outside: Position;
}
export const towns: Record<string, Town> = {
    rimmington: { name: 'Rimmington', needs: 1, cost: 5000, portal: 15478, outside: new Position(2953, 3224) },
    taverley: { name: 'Taverley', needs: 10, cost: 5000, portal: 15477, outside: new Position(2893, 3465) },
    pollnivneach: { name: 'Pollnivneach', needs: 20, cost: 7500, portal: 15479, outside: new Position(3340, 3003) },
    rellekka: { name: 'Rellekka', needs: 30, cost: 10_000, portal: 15480, outside: new Position(2670, 3631) },
    brimhaven: { name: 'Brimhaven', needs: 40, cost: 15_000, portal: 15481, outside: new Position(2757, 3178) },
    yanille: { name: 'Yanille', needs: 50, cost: 25_000, portal: 15482, outside: new Position(2544, 3096) },
};

/** Shows the loading picture while `change` puts the player in a house, or puts the house they are in together anew: their own, unless said. */
export const whileLoading = async (player: Player, change: () => void, house = houseOf(player)!): Promise<void> => {
    const { outgoingPackets, interfaceState, delayManager } = player;
    interfaceState.openWidget(LOADING, { slot: 'screen' });
    outgoingPackets.setMinimapState(MinimapState.BLACK);
    player.music.jingle(styles[house.style].jingle);
    try {
        await delayManager.scriptDelay(0);
        change();
        await delayManager.scriptDelay(0);
    } catch {
        // Logged out meanwhile
        return;
    } finally {
        // Not closeWidget, which has the server alone forget it: the client would keep the picture over all there is to click
        if (interfaceState.widgetOpen('screen', LOADING)) {
            interfaceState.closeAllSlots();
        }
        outgoingPackets.setMinimapState(MinimapState.NORMAL);
    }
};

/** What else happens as an owner comes home and goes, and as a guest comes in: a servant's doings, say. Each hears of it once the player is there. */
interface HouseWatcher {
    ownerIn?: (home: Home) => void;
    /** The owner, who is out of the house by now. */
    ownerOut?: (home: Home) => void;
    guestIn?: (home: Home, guest: Player) => void;
    /** Anybody who was in a house, owner or guest, as they leave it by whatever way: a log out too, before they are saved. */
    out?: (player: Player) => void;
    /** The house is about to be put together anew round its owner. */
    anew?: (owner: Player) => void;
    /** Building mode has gone on or off. */
    built?: (home: Home) => void;
}
const watchers: HouseWatcher[] = [];
export const watchHouses = (watcher: HouseWatcher): void => void watchers.push(watcher);

/** Two tiles north of the exit portal: recorded, and on film (WeXMyY1Xn1s, 14 August 2006, 3:08). */
export const arrivalIn = (home: Home): Position => {
    const room = home.house.rooms.find(({ pieces }) => Object.values(pieces).includes('exit_portal'))!;
    const portal = home.hotspotsIn(room).find(({ objectId }) => {
        const spot = spotOf(kindOf(room), objectId);
        return spot && room.pieces[spot.key] === 'exit_portal';
    })!;
    return new Position(portal.x, portal.y + 2, portal.level);
};

/** Puts the player in their house at once, by a spell say, or by the portal behind the loading picture. They come out `returnTo`. */
export const arriveHome = (player: Player, building: boolean, returnTo?: Position): void => {
    const home = new Home(player, building);
    const arena = openArena(player, {
        around: arrivalIn(home),
        instance: home.instance,
        returnTo: returnTo ?? townOf(houseOf(player)!).outside,
    });
    arena.onClose(() => {
        isOut(player);
        expelGuests(home);
        watchers.forEach(({ ownerOut }) => ownerOut?.(home));
    });
    watchers.forEach(({ ownerIn }) => ownerIn?.(home));
};

export const guestsOf = ({ instance, owner }: Home): Player[] => [...instance.players.values()].filter(player => player !== owner);

/**
 * Has everybody but the owner out of a house, each before the portal they came in by.
 *
 * UNVERIFIED (MF-137): that they go when the owner does, and when building mode comes on: 2009scape's. Today they may stay behind the owner (the OSRS
 * wiki). A film of 2006-07 of an owner leaving their guests would settle it.
 */
export const expelGuests = (home: Home): void => guestsOf(home).forEach(leaveHouse);

/** Puts a player in somebody else's house, if it may still be visited once the loading picture is up. */
export const visit = (player: Player, home: Home, mayVisit: () => boolean): Promise<void> => {
    const outside = player.position.copy();
    player.playSound(TELEPORT_SOUND);
    return whileLoading(
        player,
        () => {
            if (mayVisit()) {
                const arena = openArena(player, { around: arrivalIn(home), instance: home.instance, returnTo: outside });
                arena.onClose(() => isOut(player));
                watchers.forEach(({ guestIn }) => guestIn?.(home, player));
            }
        },
        home.house,
    );
};

/**
 * What stays in a house: the combat room's gloves, wooden sword and shield and pugel, poh_boxing_gloves_red to poh_pugel by Jagex's names, and the tea things
 * and drinks of the kitchen, poh_kettle_empty to poh_chefs_delight. Whoever goes out has none of them left, in the pack or on, logging out included
 * (the OSRS wiki; 2009scape has the kitchen's span of items).
 */
const STAY = [
    { from: 7671, to: 7680 },
    { from: 7688, to: 7755 },
];
/** An empty slot is null, or nothing at all for somebody who has never been saved. */
const stays = (item: Item | null | undefined): boolean => !!item && STAY.some(({ from, to }) => item.itemId >= from && item.itemId <= to);
export const leaveBehind = (player: Player): void => {
    const { inventory, equipment } = player;
    inventory.items.forEach((item, slot) => stays(item) && inventory.set(slot, null));
    const worn = [...equipment.items.keys()].filter(slot => stays(equipment.items[slot]));
    if (worn.length > 0) {
        worn.forEach(slot => equipment.remove(slot));
        player.equipmentChanged();
    }
};

const isOut = (player: Player): void => {
    watchers.forEach(({ out }) => out?.(player));
    leaveBehind(player);
};

export const townOf = ({ town }: OwnedHouse): Town => towns[town];

export const enterByPortal = (player: Player, building: boolean): Promise<void> => {
    player.playSound(TELEPORT_SOUND);
    const outside = player.position.copy();
    return whileLoading(player, () => arriveHome(player, building, outside));
};

export const leaveHouse = (player: Player): void => {
    if (homeOf(player)) {
        player.playSound(TELEPORT_SOUND);
        player.arena?.close();
    }
};

/** Building mode on or off, for an owner at home: the house is put together anew, and they stand by the portal. */
export const setBuildingMode = (player: Player, home: Home, building: boolean): Promise<void> => {
    player.sendMessage(`Building mode is now ${building ? 'on' : 'off'}.`);
    if (building) {
        expelGuests(home);
    }
    return whileLoading(player, () => {
        watchers.forEach(({ anew }) => anew?.(player));
        home.building = building;
        home.compose();
        player.teleport(arrivalIn(home), true, true);
        watchers.forEach(({ built }) => built?.(home));
    });
};
