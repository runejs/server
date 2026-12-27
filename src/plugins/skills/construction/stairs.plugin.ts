import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { WARNING } from './furniture.plugin';
import { type Home, homeOf, ownHomeOf } from './home';
import {
    MOST_ROOMS,
    OUBLIETTE,
    type OwnedRoom,
    STAIRS,
    THRONE_ROOM,
    flightThrough,
    kindOf,
    planeOf,
    roomAt,
    throughHatch,
} from './owned-house';
import { type RoomKind, piecesOf, rooms } from './rooms';
import { removeRoom } from './rooms.plugin';
import { whileLoading } from './visits';

/**
 * A house's ways up and down: the stairs of its halls and its dungeon, the entrance to that in the garden, and between the throne room and the oubliette a
 * trapdoor and a ladder. All keep the tile (recorded). "Your house can support up to 2 floors high, and 1 floor below ground" (Jagex's manual, article
 * 2564, 28 August 2006). Where one leads nowhere yet, an owner who is building may have the room at its other end built there and then.
 *
 * What is said of stairs that lead nowhere, and is asked of the oubliette, is recorded (OSRS, rsprox 2864 ticks 555 and 1480).
 *
 * UNVERIFIED (MF-130): the choice of halls, and what one is refused for, are 2009scape's, and so is that a room is turned as the one it is built from; that
 * it costs here what it does on the room menu is ours. A film of 2006-07 of an upper floor being built would settle them.
 */
const NOWHERE = 'These stairs do not lead anywhere.';
const HALLS = ['skill_hall', 'quest_hall'];
const DUNGEON_STAIRS = 'dungeon_stairs';
/** The way into the dungeon from a garden. */
const ENTRANCE = 'dungeon_entrance';
/** Which of the house's floors a player is on. */
const floorOf = (player: Player, home: Home): number => home.placeOf(player.position).level;

/** The floor above the ground, and the one below it. */
const UPSTAIRS = 1;
const UNDERGROUND = -1;

const climbTo = (player: Player, level: number): void => {
    const { x, y } = player.position;
    player.teleport(new Position(x, y, planeOf({ level })), true, true);
};

/** Has the player choose between the halls. */
const chooseHall = async (player: Player): Promise<RoomKind | null> => {
    let hall: RoomKind | null = null;
    const line = (key: string): [string, DialogueTree] => [rooms.get(key)!.name, [execute(() => (hall = rooms.get(key)!))]];
    await dialogue([player], [options => HALLS.flatMap(line)]);
    return hall;
};

/** What may be built at the other end of the ways out of a room, on this floor. */
const kindAt = (player: Player, { kind }: OwnedRoom, level: number): Promise<RoomKind | null> | RoomKind => {
    if (kind === OUBLIETTE) {
        return rooms.get(THRONE_ROOM)!;
    }
    return level > UNDERGROUND ? chooseHall(player) : rooms.get(kind === THRONE_ROOM ? OUBLIETTE : DUNGEON_STAIRS)!;
};

/** Asks whether to build a room at the other end, on this floor, and builds it: the stairs that are here are its stairs too. */
const offerRoom = async (player: Player, home: Home, from: OwnedRoom, level: number): Promise<void> => {
    const { house } = home;
    const question =
        from.kind === THRONE_ROOM
            ? 'Do you want to build an oubliette below the throne room?'
            : `Do you want to build a room at the ${level > from.level ? 'top' : 'bottom'}?`;
    let sure = false;
    await dialogue([player], [text => `${NOWHERE} ${question}`, options => ['Yes', [execute(() => (sure = true))], 'No', []]]);
    if (!sure) {
        return;
    }
    const kind = await kindAt(player, from, level);
    const place = { x: from.x, y: from.y, level };
    const mayBuild = ownHomeOf(player) === home && home.building && house.rooms.includes(from) && !roomAt(house, place);
    if (!kind || !mayBuild || player.delayManager.isDelayed()) {
        return;
    }
    const refusal =
        house.rooms.length >= MOST_ROOMS
            ? 'You currently have the maximum amount of rooms available.'
            : player.skills.getLevel('construction', true) < kind.level
              ? `You need a Construction level of ${kind.level} to buy this room.`
              : coinsHeld(player) < kind.cost
                ? `You need ${kind.cost} coins to buy this room.`
                : null;
    if (refusal) {
        await dialogue([player], [text => refusal]);
        return;
    }
    const room: OwnedRoom = { kind: kind.key, ...place, turn: from.turn, pieces: {} };
    const stairs = from.pieces[STAIRS];
    if (stairs && flightThrough(house, room, stairs).includes(from)) {
        room.pieces[STAIRS] = stairs;
    }
    payCoins(player, kind.cost);
    house.rooms.push(room);
    await whileLoading(player, () => home.compose());
};

const hasEntrance = ({ pieces }: OwnedRoom): boolean => Object.values(pieces).includes(ENTRANCE);

/** Whether what leads from the one room comes out in the other, which is above or below it. */
const leadsTo = (home: Home, from: OwnedRoom, to: OwnedRoom): boolean => {
    const [upper, lower] = from.level > to.level ? [from, to] : [to, from];
    if (upper.kind === THRONE_ROOM) {
        return lower.kind === OUBLIETTE;
    }
    if (hasEntrance(upper)) {
        return lower.kind === DUNGEON_STAIRS;
    }
    return !!to.pieces[STAIRS] && flightThrough(home.house, from).includes(to);
};

const climb = async (player: Player, home: Home, level: number): Promise<void> => {
    const here = home.roomOf(player.position);
    if (!here || player.delayManager.isDelayed()) {
        return;
    }
    const inHouse = level <= UPSTAIRS && level >= UNDERGROUND;
    const there = inHouse ? roomAt(home.house, { ...here, level }) : undefined;
    if (there && leadsTo(home, here, there)) {
        climbTo(player, level);
        return;
    }
    if (there || !inHouse || ownHomeOf(player) !== home) {
        await dialogue([player], [text => NOWHERE]);
        return;
    }
    if (home.building) {
        await offerRoom(player, home, here, level);
        return;
    }
    const end = level > here.level ? 'top' : 'bottom';
    await dialogue([player], [text => `${NOWHERE} Enter building mode to build a room at the ${end}.`]);
};

/** Takes the player a floor up or down, by what leads there from the room they are in; or says what is wanting. */
export const climbBy = (player: Player, home: Home, by: number): Promise<void> => climb(player, home, floorOf(player, home) + by);

const go =
    (by: number): objectInteractionActionHandler =>
    ({ player }: ObjectInteractionAction) => {
        const home = homeOf(player);
        return home && climbBy(player, home, by);
    };

/** A spiral staircase's first option asks, but at its head, where there is only one way. */
const eitherWay: objectInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    if (floorOf(player, home) > 0) {
        return climbBy(player, home, -1);
    }
    let by = 0;
    await dialogue(
        [player],
        [
            options =>
                titled('What would you like to do?', ['Climb Up.', [execute(() => (by = 1))], 'Climb Down.', [execute(() => (by = -1))]]),
        ],
    );
    if (by && homeOf(player) === home) {
        await climbBy(player, home, by);
    }
};

const ONLY_BUILDING = 'You can only do this in building mode.';

/** Takes away the room above or below this one, if there is one. */
const removeNextTo = async (player: Player, home: Home, here: OwnedRoom, by: number): Promise<void> => {
    const other = roomAt(home.house, { ...here, level: here.level + by });
    if (!other || kindOf(other).open) {
        await dialogue([player], [text => 'There is no room there to remove.']);
        return;
    }
    await removeRoom(player, home, other);
};

const removeOther: objectInteractionActionHandler = async ({ player }) => {
    const home = ownHomeOf(player);
    if (!home?.building) {
        player.sendMessage(ONLY_BUILDING);
        return;
    }
    const here = home.roomOf(player.position);
    let by = 0;
    await dialogue(
        [player],
        [
            options =>
                titled('Remove which room?', [
                    'Room Above',
                    [execute(() => (by = 1))],
                    'Room Below',
                    [execute(() => (by = -1))],
                    'Cancel',
                    [],
                ]),
        ],
    );
    if (!here || !by || ownHomeOf(player) !== home || !home.building) {
        return;
    }
    await removeNextTo(player, home, here, by);
};

/**
 * A trapdoor and the ladder under it lead one way, and are asked nothing first; the warning is for one that leads there: a treasure room below a throne room has none
 * (OSRS, rsprox 2864 ticks 531, 1101 and 1209).
 *
 * UNVERIFIED (MF-180): that the ladder takes away the room above without a warning, which nobody has recorded. A recording of it would settle it.
 */
const removeThrough =
    (by: number): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const home = ownHomeOf(player);
        const here = home?.building ? home.roomOf(object) : undefined;
        if (!home || !here) {
            player.sendMessage(ONLY_BUILDING);
            return;
        }
        if (by < 0 && throughHatch(home.house, here)) {
            const line = `${WARNING} If you remove this room you may be unable to access the basement from the ground floor.`;
            if (!(await dialogue([player], [text => line]))) {
                return;
            }
        }
        await removeNextTo(player, home, here, by);
    };

const staircases = HALLS.flatMap(hall => piecesOf(hall, STAIRS)).flatMap(({ objects }) => objects);
const hatches = piecesOf(THRONE_ROOM, 'trapdoor').flatMap(({ objects, open }) => [...objects, open!]);
const ladders = piecesOf(OUBLIETTE, 'ladder').flatMap(({ objects }) => objects);
/**
 * UNVERIFIED (MF-160): that the garden's entrance leads straight down as stairs do. Nobody recorded it; a film of 2006-07 of one entered would settle it.
 */
const entrances = [...new Set(['garden', 'formal_garden'].flatMap(garden => piecesOf(garden, 'centrepiece')))]
    .filter(({ key }) => key === ENTRANCE)
    .flatMap(({ objects }) => objects);
const on = (options: string, handler: objectInteractionActionHandler, objects = staircases) => ({
    type: 'object_interaction' as const,
    objectIds: [...new Set(objects)],
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:house_stairs',
    hooks: [
        on('climb-up', go(1)),
        on('climb-down', go(-1)),
        on('climb', eitherWay),
        on('enter', go(-1), entrances),
        on('remove-room', removeOther),
        on('remove-room', removeThrough(-1), hatches),
        on('remove-room', removeThrough(1), ladders),
    ],
} satisfies ContentPlugin;
