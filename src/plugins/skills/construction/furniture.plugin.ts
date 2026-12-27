import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { takeItems } from '@plugins/travel/fare';
import { furnitureMenuHook, openFurnitureMenu } from './furniture-menu';
import { type Home, homeOf, ownHomeOf } from './home';
import { canTakeBack, hasMaterials, hindrance, takeBack, takeMaterials, toolMissing } from './materials';
import { hammerNail } from './nails';
import {
    type OwnedRoom,
    STAIRS,
    THRONE_ROOM,
    exitPortals,
    flightThrough,
    keepsAnything,
    kindOf,
    leadsDown,
    throughHatch,
} from './owned-house';
import { type Piece, type Spot, type Way, looksOf, rooms, spotOf } from './rooms';
import { whileLoading } from './visits';

/**
 * Building furniture on the hotspots of a house in building mode, and taking it out again. The menu comes up a tick after the player is there; on a
 * choice it closes, the player builds, and the experience comes, all in the click's tick, and the piece stands there in the next (OSRS, cap75 ticks
 * 15532 to 15537, three times). Taken out it is gone in the answer's own tick, for nothing (ticks 15545 to 15548).
 */

/**
 * human_poh_build, human_poh_build_floor and human_poh_build_wall; farming_watering for a plant (OSRS, rsprox 2855 and 3275, 126 of them, small plants and hedges); and
 * human_pray for guards and what fills an oubliette, which come without a sound (rsprox 2857 to 2904, 60 pieces).
 */
const BUILD: Record<Way, number> = { middle: 3676, floor: 3683, wall: 3684, plant: 2293, summon: 645 };
/**
 * The hammering: the same for all that is recorded, a marble attack stone, a cage of bones and a glove rack too.
 *
 * UNVERIFIED (MF-116): that cloth sounds so as well. A recording of a rug would settle it.
 */
const HAMMERING = 'rs:sound/poh_build_wood';
const HEARD: Record<Way, string | undefined> = {
    middle: HAMMERING,
    floor: HAMMERING,
    wall: HAMMERING,
    plant: 'rs:sound/farming_watering',
    summon: undefined,
};
/** farming_wateringcan_water_spotanim */
const WATER = { id: 410, height: 92, delay: 0 };
const REMOVE = 3685;
/** Between one nail and the next. */
const NAIL_TICKS = 3;

const showWork = (player: Player, { way }: Spot): void => {
    player.playAnimation(BUILD[way]);
    const sound = HEARD[way];
    if (sound) {
        player.playSound(sound);
    }
    if (way === 'plant') {
        player.playGraphics(WATER);
    }
};

/**
 * Hammers the nails in, one by one; false when the player has run out of them, or has gone.
 *
 * What is said of each is recorded (OSRS, rsprox 1106 and 1723).
 *
 * UNVERIFIED (MF-113): that each takes three ticks: 2009scape's; OSRS has one a tick. A film of 2006-07 of a wooden chair being built would settle it.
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
        player.sendMessage(nail === 'used' ? 'You use a nail.' : 'You accidentally bend a nail.');
        left -= nail === 'used' ? 1 : 0;
    }
    return true;
};

/** Whether a piece may go there now: on an empty spot, or in place of the one it is made from. */
const mayGoThere = (player: Player, home: Home, room: OwnedRoom, spot: Spot, { key, upgradeOf }: Piece): boolean =>
    ownHomeOf(player) === home &&
    home.building &&
    home.house.rooms.includes(room) &&
    room.pieces[spot.key] === upgradeOf &&
    !inTheWay(home, room, spot, key);

/**
 * The room, and for its stairs those at their other ends: what is built at the one is built at all where these stairs stand, or none yet.
 */
const withOtherEnds = (home: Home, room: OwnedRoom, { key }: Spot, stairs?: string): OwnedRoom[] => {
    const flight = key === STAIRS ? flightThrough(home.house, room, stairs).filter(other => other !== room) : [];
    return [room, ...flight.filter(({ pieces }) => !pieces[key] || pieces[key] === stairs)];
};

/**
 * Changes what is built on a spot of these rooms, and gives what shows it. A hall whose stairs lead another way than before is another room of the map, so
 * that then the house is put together anew.
 */
const change = (
    home: Home,
    changed: OwnedRoom[],
    spot: Spot,
    how: (room: OwnedRoom) => unknown,
): ((player: Player) => void | Promise<void>) => {
    const ways = (): string => changed.map(room => leadsDown(home.house, room)).join();
    const before = ways();
    changed.forEach(how);
    return ways() === before
        ? () => changed.forEach(room => home.showSpot(room, spot))
        : player => whileLoading(player, () => home.compose());
};

// UNVERIFIED (MF-131): 2009scape's words. A film of 2006-07 of a bench or a tool store upgraded would settle them.
const ONLY_AN_UPGRADE = 'That can only be built by upgrading the previous piece of furniture.';

/** Builds a piece there of its materials; or puts one up that comes in a pack, which takes the tools alone, and teaches nothing. */
const build = async (player: Player, home: Home, room: OwnedRoom, spot: Spot, piece: Piece, flatpack?: string): Promise<void> => {
    if (player.delayManager.isDelayed()) {
        return;
    }
    if (piece.upgradeOf && !room.pieces[spot.key]) {
        player.sendMessage(ONLY_AN_UPGRADE);
        return;
    }
    if (!mayGoThere(player, home, room, spot, piece)) {
        return;
    }
    if (spot.within && !room.pieces[spot.within]) {
        await dialogue([player], [text => 'You must build a cage before you build that.']);
        return;
    }
    const why = flatpack ? toolMissing(player) : hindrance(player, spot, piece);
    if (why) {
        player.sendMessage(why);
        return;
    }
    const nails = flatpack ? 0 : (piece.nails ?? 0);
    if (nails && !(await hammerIn(player, spot, nails))) {
        return;
    }
    const atHand = flatpack ? player.inventory.has(gameId(flatpack)) : hasMaterials(player, piece);
    if (!mayGoThere(player, home, room, spot, piece) || !atHand) {
        return;
    }
    // The materials gone, the piece in the house and the experience: one step, so a save has all of it or none
    if (flatpack) {
        takeItems(player, gameId(flatpack), 1);
    } else {
        takeMaterials(player, spot, piece);
        player.skills.addExp('construction', piece.xp);
        Object.entries(piece.also ?? {}).forEach(([skill, xp]) => player.skills.addExp(skill as SkillName, xp));
        if (spot.way === 'plant') {
            // "For planting, you also receive the same experience in Farming" (Jagex's manual, article 2559)
            player.skills.addExp('farming', piece.xp);
        }
    }
    const show = change(home, withOtherEnds(home, room, spot, piece.key), spot, ({ pieces }) => (pieces[spot.key] = piece.key));
    if (!nails) {
        showWork(player, spot);
        await player.delayManager.scriptDelay(0).catch(() => undefined);
    }
    await show(player);
};

/**
 * Whether something is built where this would go, here or at the other end of the stairs.
 *
 * UNVERIFIED (MF-129): what is said of it is 2009scape's. A film of 2006-07 would settle it.
 */
const inTheWay = (home: Home, room: OwnedRoom, spot: Spot, stairs?: string): boolean =>
    !!spot.instead && withOtherEnds(home, room, spot, stairs).some(({ pieces }) => pieces[spot.instead!]);

const chooseFor = (player: Player, home: Home, room: OwnedRoom, spot: Spot): void =>
    openFurnitureMenu(
        player,
        spot,
        piece => !piece.upgradeOf && hindrance(player, spot, piece) === null,
        piece => build(player, home, room, spot, piece),
    );

const openMenu: objectInteractionActionHandler = ({ player, object }) => {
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
    chooseFor(player, home, room, spot);
};

/** The next piece made out of the one that stands there. */
const upgrade: objectInteractionActionHandler = ({ player, object }) => {
    const home = ownHomeOf(player);
    if (!home?.building) {
        player.sendMessage(NOT_BUILDING);
        return;
    }
    const room = home.roomOf(object);
    const spot = home.spotAt(object);
    const next = spot?.pieces.find(({ upgradeOf }) => upgradeOf !== undefined && upgradeOf === room?.pieces[spot.key]);
    if (room && spot && next) {
        return build(player, home, room, spot, next);
    }
};

/** "They simply use the flatpacked version with the hotspot" (Jagex's manual, article 2562, 2 November 2006). */
const unpack: itemOnObjectActionHandler = ({ player, object, item }) => {
    const home = ownHomeOf(player);
    const room = home?.building ? home.roomOf(object) : undefined;
    const spot = room && spotOf(kindOf(room), object.objectId);
    if (!home || !room || !spot) {
        return;
    }
    const piece = spot.pieces.find(({ flatpack }) => flatpack && gameId(flatpack) === item.itemId);
    if (!piece) {
        // UNVERIFIED (MF-131): 2009scape's words
        player.sendMessage("You can't build that here.");
        return;
    }
    return build(player, home, room, spot, piece, piece.flatpack);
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
    if (keepsAnything(room, spot.key)) {
        // UNVERIFIED (MF-133): the words are ours, for "you cannot remove any ... unless you have taken all ... out" (the manual, article 2870)
        player.sendMessage('You need to take everything out of it first.');
        return;
    }
    if (!canTakeBack(player, [piece])) {
        player.sendMessage(NO_ROOM_FOR_IT);
        return;
    }
    // What a cage is built round comes out before the cage (recorded: OSRS, rsprox 2872 ticks 649 to 656)
    const inside = kindOf(room).spots.find(({ key, within }) => within === spot.key && room.pieces[key]);
    return takeOut(player, home, room, inside ?? spot);
};

/** As the game begins it, in red. */
export const WARNING = '<col=800000>Warning:</col>';
/** A throne room's trapdoor, and the ladder under it. */
const HATCHES = ['trapdoor', 'ladder'];

/** Takes out what is built on a spot, once the player is sure; they get back what it showed. */
const takeOut = async (player: Player, home: Home, room: OwnedRoom, spot: Spot): Promise<void> => {
    const piece = spot.pieces.find(({ key }) => key === room.pieces[spot.key])!;
    if (HATCHES.includes(spot.key) && throughHatch(home.house, room)) {
        const where = room.kind === THRONE_ROOM ? 'below' : 'above';
        // OSRS, rsprox 2864 ticks 1985, 2188 and 3630
        await dialogue([player], [text => `${WARNING} If you remove this ladder you may be unable to access the room ${where}.`]);
    }
    let sure = false;
    await dialogue([player], [options => titled('Really remove it?', ['Yes', [execute(() => (sure = true))], 'No', []])]);
    const stillThere = home.house.rooms.includes(room) && room.pieces[spot.key] === piece.key;
    if (
        !sure ||
        !stillThere ||
        ownHomeOf(player) !== home ||
        !home.building ||
        !canTakeBack(player, [piece]) ||
        keepsAnything(room, spot.key)
    ) {
        return;
    }
    player.playAnimation(REMOVE);
    const show = change(home, withOtherEnds(home, room, spot, piece.key), spot, ({ pieces }) => delete pieces[spot.key]);
    // A portal in another frame has to be directed again (the RuneScape wiki's Portal chamber, 24 July 2008)
    delete room.directed?.[spot.key];
    takeBack(player, piece);
    await show(player);
};

/** Through the bars of a cage: what is to be inside it, or what is there out of it again (OSRS, rsprox 2872 ticks 176 to 206). */
const buildInside: objectInteractionActionHandler = async ({ player, object }) => {
    const home = ownHomeOf(player);
    const room = home?.building ? home.roomOf(object) : undefined;
    const cage = room && home?.spotAt(object);
    const spot = room && cage && kindOf(room).spots.find(({ within }) => within === cage.key);
    if (!home || !room || !spot) {
        return;
    }
    if (!room.pieces[spot.key]) {
        chooseFor(player, home, room, spot);
        return;
    }
    let sure = false;
    await dialogue([player], [options => ['Remove the contents of the oubliette', [execute(() => (sure = true))], 'Never mind', []]]);
    if (sure && ownHomeOf(player) === home && home.building && home.house.rooms.includes(room) && room.pieces[spot.key]) {
        await takeOut(player, home, room, spot);
    }
};

const spots = [...rooms.values()].flatMap(room => room.spots);

/** The spots that wall another in. */
const cages = [...rooms.values()].flatMap(room => room.spots.filter(({ key }) => room.spots.some(({ within }) => within === key)));

/** The looks of the pieces that another is made out of. */
const upgradable = [
    ...new Set(
        spots.flatMap(({ pieces }) => {
            const bases = new Set(pieces.map(({ upgradeOf }) => upgradeOf));
            return pieces.filter(({ key }) => bases.has(key)).map(({ objects: [look] }) => look);
        }),
    ),
];

export default {
    pluginId: 'rs:house_furniture',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [...new Set(spots.flatMap(({ hotspots }) => hotspots))],
            options: 'build',
            walkTo: true,
            handler: openMenu,
        },
        {
            type: 'object_interaction',
            objectIds: [...new Set(spots.flatMap(({ pieces }) => pieces.flatMap(looksOf)))],
            options: 'remove',
            walkTo: true,
            handler: remove,
        },
        {
            type: 'object_interaction',
            objectIds: [...new Set(cages.flatMap(({ pieces }) => pieces.map(({ objects: [bars] }) => bars)))],
            options: 'build-in',
            walkTo: true,
            handler: buildInside,
        },
        {
            type: 'object_interaction',
            objectIds: upgradable,
            options: 'upgrade',
            walkTo: true,
            handler: upgrade,
        },
        {
            type: 'item_on_object',
            objectIds: [
                ...new Set(spots.filter(({ pieces }) => pieces.some(({ flatpack }) => flatpack)).flatMap(({ hotspots }) => hotspots)),
            ],
            itemIds: [...new Set(spots.flatMap(({ pieces }) => pieces.flatMap(({ flatpack }) => flatpack ?? [])))],
            walkTo: true,
            handler: unpack,
        },
        furnitureMenuHook,
    ],
} satisfies ContentPlugin;
