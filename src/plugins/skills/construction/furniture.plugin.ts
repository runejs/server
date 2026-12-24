import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { type Home, homeOf, ownHomeOf } from './home';
import { canTakeBack, hasMaterials, hindrance, materialLines, pieceName, takeBack, takeMaterials } from './materials';
import { hammerNail } from './nails';
import { type OwnedRoom, STAIRS, exitPortals, hallAtOtherEnd, kindOf } from './owned-house';
import { type Piece, type Spot, type Way, looksOf, rooms, spotOf } from './rooms';

/**
 * Building furniture on the hotspots of a house in building mode, and taking it out again. The menu comes up a tick after the player is there; on a
 * choice it closes, the player builds, and the experience comes, all in the click's tick, and the piece stands there in the next (OSRS, cap75 ticks
 * 15532 to 15537, three times). Taken out it is gone in the answer's own tick, for nothing (ticks 15545 to 15548).
 */

/** The menu of seven pieces, and that of three. A picture's place is its row's: the wide one fills its two columns from the left, four rows deep. */
interface Menu {
    widget: number;
    pictures: number;
    places: number[];
    firstLine: number;
    firstLevel: number;
    /** Tells the client which rows are not crossed out. */
    light: (player: Player, rows: boolean[]) => void;
}
const LINES_A_ROW = 5;
const SCRATCH_VARP = 261;
const MENUS: Record<'wide' | 'small', Menu> = {
    wide: {
        widget: 396,
        pictures: 132,
        places: [0, 2, 4, 6, 1, 3, 5],
        firstLine: 97,
        firstLevel: 140,
        light: (player, rows) =>
            player.outgoingPackets.updateClientConfig(
                SCRATCH_VARP,
                rows.reduce((bits, lit, row) => bits | (lit ? 1 << (row + 1) : 0), 0),
            ),
    },
    // UNVERIFIED (MF-115): that a spot with three pieces has the menu of three: it is in the cache, and nothing else is known to use it.
    // A film of 2006-07 of a rug, a fireplace or curtains being built would settle it.
    small: {
        widget: 394,
        pictures: 106,
        places: [0, 1, 2],
        firstLine: 91,
        firstLevel: 110,
        light: (player, rows) => rows.forEach((lit, row) => player.outgoingPackets.updateClientConfig(SCRATCH_VARP + row, lit ? 1 : 0)),
    },
};
const menuFor = ({ pieces }: Spot): Menu => (pieces.length <= MENUS.small.places.length ? MENUS.small : MENUS.wide);

/** What each player has a menu open for. */
const choosing = new WeakMap<Player, { home: Home; room: OwnedRoom; spot: Spot }>();

const openMenu = (player: Player, home: Home, room: OwnedRoom, spot: Spot): void => {
    const { widget, pictures, places, firstLine, firstLevel, light } = menuFor(spot);
    choosing.set(player, { home, room, spot });
    places.forEach((_, row) => {
        const piece = spot.pieces[row];
        const lines = piece ? [pieceName(piece), ...materialLines(spot, piece)] : [];
        for (let line = 0; line < LINES_A_ROW; line++) {
            player.modifyWidget(widget, { childId: firstLine + row * LINES_A_ROW + line, text: lines[line] ?? '' });
        }
        player.modifyWidget(widget, { childId: firstLevel + row, text: piece ? `Level ${piece.level}` : '' });
    });
    light(
        player,
        places.map((_, row) => !spot.pieces[row] || hindrance(player, spot, spot.pieces[row]) === null),
    );
    player.interfaceState.openWidget(widget, { slot: 'screen' });
    const shown = Array.from({ length: Math.max(...places) + 1 }, (_, place) => spot.pieces[places.indexOf(place)]);
    player.outgoingPackets.sendUpdateAllWidgetItemsById(
        { widgetId: widget, containerId: pictures },
        shown.map(piece => (piece ? gameId(piece.icon) : null)),
    );
};

/** human_poh_build, human_poh_build_floor and human_poh_build_wall; how a plant is planted is 2009scape's. */
const BUILD: Record<Way, number> = { middle: 3676, floor: 3683, wall: 3684, plant: 3691 };
/**
 * The hammering: recorded for a piece of wood.
 *
 * UNVERIFIED (MF-116): that everything sounds so but a plant, which makes none; and 3691 for a plant, 2009scape's. The cache has poh_build_stone,
 * poh_build_metal and poh_cloth besides. A recording of a fireplace, a rug, a portal and a plant would settle them.
 */
const HAMMERING = 'rs:sound/poh_build_wood';
const REMOVE = 3685;
/** Between one nail and the next. */
const NAIL_TICKS = 3;

const showWork = (player: Player, { way }: Spot): void => {
    player.playAnimation(BUILD[way]);
    if (way !== 'plant') {
        player.playSound(HAMMERING);
    }
};

/**
 * Hammers the nails in, one by one; false when the player has run out of them, or has gone.
 *
 * UNVERIFIED (MF-113): what is said of a nail, and that each takes three ticks: 2009scape's. A film of 2006-07 of a wooden chair being built would
 * settle it.
 */
const hammerIn = async (player: Player, spot: Spot, nails: number): Promise<boolean> => {
    for (let left = nails; left > 0; ) {
        showWork(player, spot);
        try {
            await player.delayManager.scriptDelay(NAIL_TICKS - 1);
        } catch {
            return false;
        }
        const nail = hammerNail(player);
        if (!nail) {
            player.sendMessage("You don't have the right materials.");
            return false;
        }
        player.sendMessage(nail === 'used' ? 'You use a nail.' : 'You accidently bend a nail.');
        left -= nail === 'used' ? 1 : 0;
    }
    return true;
};

const isFree = (player: Player, home: Home, room: OwnedRoom, spot: Spot): boolean =>
    ownHomeOf(player) === home && home.building && home.house.rooms.includes(room) && !room.pieces[spot.key] && !inTheWay(home, room, spot);

/** The room, and for its stairs the hall at their other end: what is built at the one is built at the other. */
const withOtherEnd = (home: Home, room: OwnedRoom, { key }: Spot): OwnedRoom[] => {
    const other = key === STAIRS ? hallAtOtherEnd(home.house, room) : undefined;
    return other ? [room, other] : [room];
};

const make = async (player: Player, home: Home, room: OwnedRoom, spot: Spot, piece: Piece): Promise<void> => {
    if (player.delayManager.isDelayed() || !isFree(player, home, room, spot)) {
        return;
    }
    const why = hindrance(player, spot, piece);
    if (why) {
        player.sendMessage(why);
        return;
    }
    if (piece.nails && !(await hammerIn(player, spot, piece.nails))) {
        return;
    }
    if (!isFree(player, home, room, spot) || !hasMaterials(player, piece)) {
        return;
    }
    // The materials gone, the piece in the house and the experience: one step, so a save has all of it or none
    takeMaterials(player, spot, piece);
    const changed = withOtherEnd(home, room, spot);
    changed.forEach(({ pieces }) => (pieces[spot.key] = piece.key));
    player.skills.addExp('construction', piece.xp);
    Object.entries(piece.also ?? {}).forEach(([skill, xp]) => player.skills.addExp(skill as SkillName, xp));
    if (spot.way === 'plant') {
        // "For planting, you also receive the same experience in Farming" (Jagex's manual, article 2559)
        player.skills.addExp('farming', piece.xp);
    }
    if (!piece.nails) {
        showWork(player, spot);
        await player.delayManager.scriptDelay(0).catch(() => undefined);
    }
    changed.forEach(each => home.showSpot(each, spot));
};

/**
 * Whether something is built where this would go, here or at the other end of the stairs.
 *
 * UNVERIFIED (MF-129): what is said of it is 2009scape's. A film of 2006-07 would settle it.
 */
const inTheWay = (home: Home, room: OwnedRoom, spot: Spot): boolean =>
    !!spot.instead && withOtherEnd(home, room, spot).some(({ pieces }) => pieces[spot.instead!]);

const build: objectInteractionActionHandler = ({ player, object }) => {
    const home = ownHomeOf(player);
    const room = home?.building ? home.roomOf(object) : undefined;
    const spot = room && spotOf(kindOf(room), object.objectId);
    if (!home || !room || !spot || room.pieces[spot.key]) {
        return;
    }
    if (inTheWay(home, room, spot)) {
        player.sendMessage(spot.key === STAIRS ? "You can't build a staircase on a rug." : "You can't build a rug under a staircase.");
        return;
    }
    openMenu(player, home, room, spot);
};

const choose: itemInteractionActionHandler = ({ player, widgetId, itemSlot }) => {
    const chosen = choosing.get(player);
    if (!chosen || menuFor(chosen.spot).widget !== widgetId || !player.interfaceState.widgetOpen('screen', widgetId)) {
        return;
    }
    const { home, room, spot } = chosen;
    const piece = spot.pieces[menuFor(spot).places.indexOf(itemSlot)];
    choosing.delete(player);
    player.interfaceState.closeAllSlots();
    if (piece) {
        return make(player, home, room, spot, piece);
    }
};

// UNVERIFIED (MF-114): what is said out of building mode, and of the last portal, is 2009scape's. A film of 2006-07 would settle it.
const NOT_BUILDING = 'You have to be in building mode to do this.';
/**
 * Armour and trophies come back when they are taken out (Jagex's manual, articles 2564 and 2567, 28 August 2006), so not into a full pack.
 *
 * UNVERIFIED (MF-129): the words are ours. A film of 2006-07 would settle them.
 */
export const NO_ROOM_FOR_IT = "You don't have enough inventory space to take that back.";
const LAST_PORTAL = 'You need at least one portal, how else would you leave your house?';

const remove: objectInteractionActionHandler = async ({ player, object }) => {
    const home = ownHomeOf(player);
    if (!home?.building) {
        if (homeOf(player)) {
            player.sendMessage(NOT_BUILDING);
        }
        return;
    }
    const room = home.roomOf(object);
    const spot = home.spotAt(object);
    const piece = spot?.pieces.find(({ key }) => key === room?.pieces[spot.key]);
    if (!room || !spot || !piece || !looksOf(piece).includes(object.objectId)) {
        return;
    }
    if (piece.key === 'exit_portal' && exitPortals(home.house) <= 1) {
        player.sendMessage(LAST_PORTAL);
        return;
    }
    if (!canTakeBack(player, [piece])) {
        player.sendMessage(NO_ROOM_FOR_IT);
        return;
    }
    let sure = false;
    await dialogue([player], [options => titled('Really remove it?', ['Yes', [execute(() => (sure = true))], 'No', []])]);
    const stillThere = home.house.rooms.includes(room) && room.pieces[spot.key] === piece.key;
    if (!sure || !stillThere || ownHomeOf(player) !== home || !home.building || !canTakeBack(player, [piece])) {
        return;
    }
    player.playAnimation(REMOVE);
    const changed = withOtherEnd(home, room, spot);
    changed.forEach(({ pieces }) => delete pieces[spot.key]);
    takeBack(player, piece);
    changed.forEach(each => home.showSpot(each, spot));
};

const spots = [...rooms.values()].flatMap(room => room.spots);

export default {
    pluginId: 'rs:house_furniture',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [...new Set(spots.flatMap(({ hotspots }) => hotspots))],
            options: 'build',
            walkTo: true,
            handler: build,
        },
        {
            type: 'object_interaction',
            objectIds: [...new Set(spots.flatMap(({ pieces }) => pieces.flatMap(looksOf)))],
            options: 'remove',
            walkTo: true,
            handler: remove,
        },
        {
            type: 'item_interaction',
            widgets: Object.values(MENUS).map(({ widget, pictures }) => ({ widgetId: widget, containerId: pictures })),
            handler: choose,
        },
    ],
} satisfies ContentPlugin;
