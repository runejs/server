import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { withBankPin } from '@plugins/objects/bank/bank-pin-screens';
import { type Home, homeOf, ownHomeOf } from './home';
import { type Line, type Listing, STORES, isKept, move, storeOf } from './keeping';
import type { OwnedRoom } from './owned-house';
import { piecesOf } from './rooms';

/**
 * A costume room's furniture, which is opened, searched and shut: its owner's PIN is asked for first, and "only the owner of the house may add or remove
 * items from the costume room, though visitors may view the collections" (the RuneScape wiki, 24 December 2006).
 *
 * Not here: that holiday items "you are entitled to reclaim" appear in the toy box by themselves (Jagex's manual, article 2870), for no holiday's
 * event is in the game.
 */

/** The 435's screen for it: thirty lines, each with a name, a picture, and a shade over it for what is not there. */
const Screen = { widget: 467, title: 225, pictures: 164, lines: 30, name: 55, line: 56, shaded: 165, shade: 166 };
/** From one line's parts to the next one's. */
const APART = 2;

const COSTUME_ROOM = 'costume_room';

interface Looking {
    home: Home;
    room: OwnedRoom;
    spot: string;
    listing: Listing;
}
const looking = new WeakMap<Player, Looking>();

const show = (player: Player, { room, spot, listing: { title, lines } }: Looking): void => {
    const { widget } = Screen;
    player.modifyWidget(widget, { childId: Screen.title, text: title });
    for (let row = 0; row < Screen.lines; row++) {
        const line: Line | undefined = lines[row];
        player.modifyWidget(widget, { childId: Screen.name + row * APART, text: line?.name ?? '' });
        player.modifyWidget(widget, { childId: Screen.shade + row * APART, hidden: !line || isKept(room, spot, line) });
    }
    player.outgoingPackets.sendUpdateAllWidgetItemsById(
        { widgetId: widget, containerId: Screen.pictures },
        Array.from({ length: Screen.lines }, (_, row) => (lines[row] ? gameId(lines[row].picture) : null)),
    );
};

/** Asks which level of the treasures to show, where there are more; null for none. */
const whichOf = async (player: Player, listings: Listing[]): Promise<Listing | null> => {
    if (listings.length < 2) {
        return listings[0] ?? null;
    }
    let chosen: Listing | null = null;
    // UNVERIFIED (MF-133): the question is 2009scape's
    await dialogue(
        [player],
        [
            options =>
                titled(
                    'Take which level of Treasure Trail reward?',
                    listings.flatMap((listing, at): [string, DialogueTree] => [`Level ${at + 1}`, [execute(() => (chosen = listing))]]),
                ),
        ],
    );
    return chosen;
};

const search: objectInteractionActionHandler = ({ player, object }) => {
    const home = homeOf(player);
    const room = home?.roomOf(object);
    const spot = home?.spotAt(object)?.key;
    const store = room && spot ? storeOf(room, spot) : undefined;
    if (!home || !room || !spot || !store) {
        return;
    }
    const look = async (): Promise<void> => {
        const listing = await whichOf(player, store.listings);
        if (!listing || homeOf(player) !== home || !home.house.rooms.includes(room)) {
            return;
        }
        const now = { home, room, spot, listing };
        player.interfaceState.openWidget(Screen.widget, { slot: 'screen' });
        looking.set(player, now);
        show(player, now);
    };
    if (ownHomeOf(player) === home) {
        withBankPin(player, look);
        return;
    }
    return look();
};

const chooseLine: buttonActionHandler = ({ player, buttonId }) => {
    const now = looking.get(player);
    if (!now || !player.interfaceState.widgetOpen('screen', Screen.widget) || ownHomeOf(player) !== now.home) {
        return;
    }
    const { home, room, spot, listing } = now;
    const line = listing.lines[Math.floor((buttonId - (buttonId < Screen.shaded ? Screen.line : Screen.shaded)) / APART)];
    if (!line || !home.house.rooms.includes(room) || !storeOf(room, spot)) {
        return;
    }
    player.sendMessage(move(player, room, spot, line));
    show(player, now);
};

/** The open one of each is the object after the shut one; the racks have no doors. */
const shut = Object.keys(STORES)
    .filter(spot => spot !== 'cape_rack')
    .flatMap(spot => piecesOf(COSTUME_ROOM, spot).map(({ objects }) => objects[0]));
const wardrobes = piecesOf(COSTUME_ROOM, 'magic_wardrobe').map(({ objects }) => objects[0]);
const racks = piecesOf(COSTUME_ROOM, 'cape_rack').map(({ objects }) => objects[0]);

/** human_openchest and human_closechest; a wardrobe is reached into the same, with door_open, and stands open a tick later (OSRS, rsprox 1694 tick 4878). */
const Doors = {
    chest: { open: 536, close: 535, opens: 'rs:sound/chest_open', closes: 'rs:sound/chest_close' },
    wardrobe: { open: 536, close: 535, opens: 'rs:sound/door_open', closes: 'rs:sound/wardrobe_close' },
};
const doorsOf = (closed: number) => (wardrobes.includes(closed) ? Doors.wardrobe : Doors.chest);

const WARDROBE_CREAKS = 15;

// UNVERIFIED (MF-133): that the chests sound and move as the game's others, and how a wardrobe is shut. A recording of each would settle it.
const open: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home || player.delayManager.isDelayed()) {
        return;
    }
    const doors = doorsOf(object.objectId);
    const isWardrobe = doors === Doors.wardrobe;
    player.playAnimation(doors.open);
    player.playSound(doors.opens, 1, isWardrobe ? WARDROBE_CREAKS : 0);
    if (isWardrobe) {
        await schedule(1);
    }
    // Unless somebody else has opened it meanwhile, or it was taken out
    if (home.spotAt(object) && home.standingOn(object)?.objectId === object.objectId) {
        home.swap(object, object.objectId + 1);
    }
};
const close: objectInteractionActionHandler = ({ player, object }) => {
    const home = homeOf(player);
    if (home) {
        const doors = doorsOf(object.objectId - 1);
        player.playAnimation(doors.close);
        player.playSound(doors.closes);
        home.swap(object, object.objectId - 1);
    }
};

const opened = shut.map(id => id + 1);
const everyLine = Array.from({ length: Screen.lines }, (_, row) => row * APART);

export default {
    pluginId: 'rs:house_costume_room',
    hooks: [
        { type: 'object_interaction', objectIds: shut, options: 'open', walkTo: true, handler: open },
        { type: 'object_interaction', objectIds: opened, options: 'close', walkTo: true, handler: close },
        { type: 'object_interaction', objectIds: [...opened, ...racks], options: 'search', walkTo: true, handler: search },
        {
            type: 'button',
            widgetId: Screen.widget,
            buttonIds: [...everyLine.map(part => Screen.line + part), ...everyLine.map(part => Screen.shaded + part)],
            handler: chooseLine,
        },
    ],
} satisfies ContentPlugin;
