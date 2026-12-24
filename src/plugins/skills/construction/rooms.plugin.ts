import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { ComposedMap } from '@engine/world/map/composed-map';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { type Home, ownHomeOf } from './home';
import {
    MOST_ROOMS,
    type OwnedRoom,
    type Place,
    beyond,
    exitPortals,
    fitsThePlot,
    kindOf,
    roomAt,
    turnsThatMeet,
    widestAt,
} from './owned-house';
import { type RoomKind, rooms, spotOf } from './rooms';
import { styles } from './styles';
import { whileLoading } from './visits';

/**
 * Building a room on, by the hotspot in a doorway, and taking one away: the menu of the 435's interface 402, the room to be shown in outline and turned,
 * and the house put together anew around the player (OSRS, cap1102 ticks 10804 to 10810).
 *
 * UNVERIFIED (MF-117): the refusals, and "Remove the parlour?", are 2009scape's: Jagex's manual (article 2556) only says that one is asked. A film of
 * 2006-07 with the chatbox in it would settle them.
 */
const ROOM_MENU = 402;
const FIRST_BUTTON = 160;
const BUTTONS = 21;
/** The menu has the prices in yellow that the player can pay, by its own sums on what this varp holds. */
const COINS_VARP = 261;

const Refusal = {
    full: 'You currently have the maximum amount of rooms available.',
    noSpace: "There's no space to build this room.",
    level: ({ level }: RoomKind) => `You need a Construction level of ${level} to buy this room.`,
    coins: ({ cost }: RoomKind) => `You need ${cost} coins to buy this room.`,
    portal: "You can't remove the garden with your portal in it.",
    // UNVERIFIED (MF-117): ours, for the rooms that are still to come
    notYet: 'That room cannot be built yet.',
};

/** The doorway each player has the menu open for. */
const choosing = new WeakMap<Player, { home: Home; place: Place; side: number }>();

const tell = (player: Player, line: string) => dialogue([player], [text => line]);

const stillBuilding = (player: Player, home: Home): boolean =>
    ownHomeOf(player) === home && home.building && !player.delayManager.isDelayed();

const removeRoom = async (player: Player, home: Home, room: OwnedRoom): Promise<void> => {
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
    house.rooms.splice(house.rooms.indexOf(room), 1);
    await whileLoading(player, () => home.compose());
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
        return removeRoom(player, home, there);
    }
    if (home.house.rooms.length >= MOST_ROOMS) {
        player.sendMessage(Refusal.full);
        return;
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
    const map = new ComposedMap(home.cornerOf(place), [[[{ from: { ...kind.from, level: style.level }, turn }]]]);
    drawing.composeMap(map);
    return map.allObjects.filter(({ objectId, type }) => type !== FLOOR && (spotOf(kind, objectId) || objectId in style.doors));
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
    const kind = [...rooms.values()].find(({ button }) => button === buttonId);
    if (!kind) {
        await tell(player, Refusal.notYet);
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
            objectIds: Object.values(styles).flatMap(({ doors }) => Object.keys(doors).map(Number)),
            options: 'build',
            walkTo: true,
            handler: atTheDoor,
        },
        {
            type: 'button',
            widgetId: ROOM_MENU,
            buttonIds: Array.from({ length: BUTTONS }, (_, room) => FIRST_BUTTON + room),
            handler: chooseRoom,
        },
    ],
} satisfies ContentPlugin;
