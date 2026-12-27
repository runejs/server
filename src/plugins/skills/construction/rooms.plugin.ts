import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { ComposedMap, LEVELS } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { NO_ROOM_FOR_IT } from './furniture.plugin';
import { type Home, ownHomeOf } from './home';
import { canTakeBack, takeBack } from './materials';
import {
    MOST_ROOMS,
    type OwnedRoom,
    type Place,
    beyond,
    exitPortals,
    fitsThePlot,
    keepsAnything,
    kindOf,
    leadsDown,
    planeOf,
    roomAt,
    turnsThatMeet,
    widestAt,
} from './owned-house';
import { type Piece, type RoomKind, mapCornerOf, rooms, spotOf } from './rooms';
import { DUNGEON_DOORWAY, inStyle, styles } from './styles';
import { whileLoading } from './visits';

/**
 * Building a room on, by the hotspot in a doorway, and taking one away: the menu of the 435's interface 402, the room to be shown in outline and turned,
 * and the house put together anew around the player (OSRS, cap1102 ticks 10804 to 10810).
 *
 * "Remove the oubliette?" and "Room deleted!" are recorded too (rsprox 2857 tick 71, 2864 ticks 534 and 1209).
 *
 * UNVERIFIED (MF-117): the refusals are 2009scape's. A film of 2006-07 with the chatbox in it would settle them.
 */
const ROOM_MENU = 402;
/** The menu has the prices in yellow that the player can pay, by its own sums on what this varp holds. */
const COINS_VARP = 261;

const Refusal = {
    full: 'You currently have the maximum amount of rooms available.',
    noSpace: "There's no space to build this room.",
    level: ({ level }: RoomKind) => `You need a Construction level of ${level} to buy this room.`,
    coins: ({ cost }: RoomKind) => `You need ${cost} coins to buy this room.`,
    portal: "You can't remove the garden with your portal in it.",
    supports: "You can't remove a room supporting another room.",
    nothingBelow: "You can't build a room here, you need a room to build on.",
    gardenAbove: 'A garden can only be on ground floor.',
    // UNVERIFIED (MF-160): ours, both. A film of 2006-07 of the room menu opened at a doorway of the dungeon would settle it
    onlyBelow: 'That room can only be built underground.',
    notBelow: 'That room cannot be built underground.',
    // UNVERIFIED (MF-133): ours, for "You can only have one costume room" and that what is in it must come out first (the manual, article 2870)
    only: ({ name }: RoomKind) => `You can only have one ${name.toLowerCase()}.`,
    keeps: 'You need to take everything out of its furniture first.',
};

/** The doorway each player has the menu open for. */
const choosing = new WeakMap<Player, { home: Home; place: Place; side: number }>();

const tell = (player: Player, line: string) => dialogue([player], [text => line]);

const piecesIn = (room: OwnedRoom): Piece[] =>
    kindOf(room).spots.flatMap(({ key, pieces }) => pieces.find(piece => piece.key === room.pieces[key]) ?? []);

const stillBuilding = (player: Player, home: Home): boolean =>
    ownHomeOf(player) === home && home.building && !player.delayManager.isDelayed();

/**
 * Takes a room away once the player is sure. Who stands in it comes out on `stand`: on an upper floor there is nothing else to stand on.
 */
export const removeRoom = async (player: Player, home: Home, room: OwnedRoom, stand?: Position): Promise<void> => {
    let sure = false;
    await dialogue(
        [player],
        [options => titled(`Remove the ${kindOf(room).name.toLowerCase()}?`, ['Yes', [execute(() => (sure = true))], 'No', []])],
    );
    const { house } = home;
    if (!sure || !stillBuilding(player, home) || !house.rooms.includes(room)) {
        return;
    }
    if (Object.values(room.pieces).includes('exit_portal') && exitPortals(house) <= 1) {
        await tell(player, Refusal.portal);
        return;
    }
    if (room.level >= 0 && roomAt(house, { ...room, level: room.level + 1 })) {
        await tell(player, Refusal.supports);
        return;
    }
    if (keepsAnything(room)) {
        await tell(player, Refusal.keeps);
        return;
    }
    const pieces = piecesIn(room);
    if (!canTakeBack(player, pieces)) {
        await tell(player, NO_ROOM_FOR_IT);
        return;
    }
    house.rooms.splice(house.rooms.indexOf(room), 1);
    pieces.forEach(piece => takeBack(player, piece));
    player.sendMessage('Room deleted!');
    await whileLoading(player, () => {
        home.compose();
        if (stand && !home.roomOf(player.position)) {
            player.teleport(stand, true, true);
        }
    });
};

const atTheDoor: objectInteractionActionHandler = ({ player, object }) => {
    const home = ownHomeOf(player);
    const from = home?.building ? home.roomOf(object) : undefined;
    if (!home || !from) {
        return;
    }
    const place = beyond(from, object.orientation);
    const there = roomAt(home.house, place);
    if (there) {
        return removeRoom(player, home, there, new Position(object.x, object.y, object.level));
    }
    if (home.house.rooms.length >= MOST_ROOMS) {
        player.sendMessage(Refusal.full);
        return;
    }
    const below = roomAt(home.house, { ...place, level: place.level - 1 });
    if (place.level > 0 && (!below || kindOf(below).open)) {
        return tell(player, Refusal.nothingBelow).then(() => undefined);
    }
    choosing.set(player, { home, place, side: object.orientation });
    player.outgoingPackets.updateClientConfig(COINS_VARP, coinsHeld(player));
    player.interfaceState.openWidget(ROOM_MENU, { slot: 'screen' });
};

/** What a room would have to build on, as it would stand there: what is on the floor is not shown (recorded). */
const FLOOR = 22;
const outlineOf = (home: Home, kind: RoomKind, place: Place, turn: number): LandscapeObject[] => {
    const style = styles[home.house.style];
    const drawing = new WorldInstance('outline');
    const down = leadsDown(home.house, { kind: kind.key, ...place, turn, pieces: {} });
    const piece = { from: inStyle(style, mapCornerOf(kind, down)), turn };
    // Only its own floor
    const map = new ComposedMap(
        home.cornerOf(place),
        Array.from({ length: LEVELS }, (_, plane) => [[plane === planeOf(place) ? piece : null]]),
    );
    drawing.composeMap(map);
    const isDoorway = (id: number): boolean => id in style.doors || id === DUNGEON_DOORWAY;
    return map.allObjects.filter(({ objectId, type }) => type !== FLOOR && (spotOf(kind, objectId) || isDoorway(objectId)));
};

/** Has the player turn the room until it is right: the turn to build it in, or null. */
const turnIt = async (player: Player, home: Home, kind: RoomKind, place: Place, turns: number[]): Promise<number | null> => {
    for (let at = 0; ; ) {
        const outline = outlineOf(home, kind, place, turns[at]);
        outline.forEach(object => home.instance.spawnGameObject(object));
        let answer: 'right' | 'left' | 'build' | null = null;
        const answers = (what: typeof answer) => [execute(() => (answer = what))];
        await dialogue(
            [player],
            [
                options => [
                    'Rotate clockwise',
                    answers('right'),
                    'Rotate anticlockwise',
                    answers('left'),
                    'Build',
                    answers('build'),
                    'Cancel',
                    [],
                ],
            ],
        );
        outline.forEach(object => home.instance.despawnGameObject(object));
        if (answer === null || !stillBuilding(player, home)) {
            return null;
        }
        if (answer === 'build') {
            return turns[at];
        }
        at = (at + (answer === 'right' ? 1 : turns.length - 1)) % turns.length;
    }
};

const chooseRoom: buttonActionHandler = async ({ player, buttonId }) => {
    const chosen = choosing.get(player);
    if (!chosen || !player.interfaceState.widgetOpen('screen', ROOM_MENU)) {
        return;
    }
    const { home, place, side } = chosen;
    choosing.delete(player);
    player.interfaceState.closeAllSlots();
    if (!stillBuilding(player, home)) {
        return;
    }
    const kind = [...rooms.values()].find(({ button }) => button === buttonId)!;
    if (kind.below !== place.level < 0) {
        await tell(player, kind.below ? Refusal.onlyBelow : Refusal.notBelow);
        return;
    }
    if (kind.open && place.level > 0) {
        await tell(player, Refusal.gardenAbove);
        return;
    }
    if (kind.only && home.house.rooms.some(room => room.kind === kind.key)) {
        await tell(player, Refusal.only(kind));
        return;
    }
    // What the player has learnt, not what they have drunk: a room stays (2009scape)
    const level = player.skills.getLevel('construction', true);
    if (level < kind.level) {
        await tell(player, Refusal.level(kind));
        return;
    }
    if (coinsHeld(player) < kind.cost) {
        await tell(player, Refusal.coins(kind));
        return;
    }
    const turns = turnsThatMeet(kind, side);
    const mayStand = (): boolean =>
        !roomAt(home.house, place) && home.house.rooms.length < MOST_ROOMS && fitsThePlot(home.house, place, widestAt(level));
    if (!turns.length || !mayStand()) {
        await tell(player, Refusal.noSpace);
        return;
    }
    const turn = await turnIt(player, home, kind, place, turns);
    if (turn === null || !mayStand() || coinsHeld(player) < kind.cost) {
        return;
    }
    // The coins gone and the room there: one step, so a save has both or neither
    payCoins(player, kind.cost);
    home.house.rooms.push({ kind: kind.key, ...place, turn, pieces: {} });
    await whileLoading(player, () => home.compose());
};

export default {
    pluginId: 'rs:house_rooms',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [...Object.values(styles).flatMap(({ doors }) => Object.keys(doors).map(Number)), DUNGEON_DOORWAY],
            options: 'build',
            walkTo: true,
            handler: atTheDoor,
        },
        {
            type: 'button',
            widgetId: ROOM_MENU,
            buttonIds: [...rooms.values()].map(({ button }) => button),
            handler: chooseRoom,
        },
    ],
} satisfies ContentPlugin;
