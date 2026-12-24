import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { CHART, SEXTANT, WATCH } from './tools.plugin';

/**
 * Looking through the sextant (Lost City 377's trail_sextant.rs2, on the 435's interface 365): four buttons bring the horizon and the sun to the
 * middle of the eye piece, and then "Get Location" gives where the player stands, in degrees and minutes from the Observatory.
 */
const SCREEN = 365;
/** The parts that move: Jagex's interface of 377 has a "Close Window" the 435 lacks, so those after it are one lower here. */
const Part = { horizon: 1, sun: 2, frameBack: 8, needle: 9, frameFront: 10 };
const Button = { frameUp: 4, frameDown: 5, needleUp: 6, needleDown: 7, getLocation: 11 };
/** trail_sextant_back01 to 15, then trail_sextant_arm01 to 58: a picture of the frame, or of the needle, at each of its places. */
const FIRST_PICTURE = 934;
const LAST_PICTURE = 1006;
/** The frame's places run from 0 to 14, and the needle's from 15 past the frame's to 45 on. */
const FRAME_MOST = 14;
const NEEDLE_FROM = 15;
const NEEDLE_PLACES = 45;
const HORIZON_STEP = 7;
const SUN_STEP = 2;

/** The dungeons lie north of this, 6400 tiles from the ground above them. */
const NORTHMOST_ABOVE_GROUND = 6400;
/** Underground the sun is out of sight. */
const NO_SUN = 872;
/** Where it does not work: the Fisher Realm, the Watchtower's top floor, the runes' altars and the Viyeldi caves. */
const NOWHERE = [
    { squares: [41, 42, 43], row: 73, levels: [0, 1, 2] },
    { squares: [45], row: 73, levels: [2] },
    { squares: [37], row: 73, levels: [0] },
    { squares: Array.from({ length: 13 }, (_, index) => 32 + index), row: 75, levels: [0] },
];

/** The Observatory, and the minutes to a tile. */
const OBSERVATORY = { x: 2440, y: 3161 };
const MINUTES_PER_THOUSAND_TILES = 1875;

export interface View {
    /** How far each is from the middle. */
    horizon: number;
    sun: number;
    frame: number;
    needle: number;
}

const upTo = (most: number, roll: () => number): number => Math.floor(roll() * most);

/** The place of the frame at which the horizon is in the middle. */
const FRAME_LEVEL = 8;

/**
 * The sextant as it is picked up. The needle is somewhere on the other side from the sun, as Lost City 377 draws it, and always where the sun can
 * be brought to the middle: its own draw, which it calls a very basic one, leaves some that cannot.
 */
export const pickedUp = (underground: boolean, roll: () => number): View => {
    const frame = upTo(FRAME_MOST + 1, roll);
    const sun = underground ? NO_SUN : -60 + upTo(60, roll) * SUN_STEP;
    const drawn = sun < -40 ? upTo(11, roll) : sun < 0 ? upTo(23, roll) : sun < 40 ? 23 + upTo(23, roll) : 35 + upTo(8, roll);
    // How far the needle must go up once the horizon is level
    const up = (SUN_STEP * (FRAME_LEVEL - frame) - sun) / SUN_STEP;
    const place = underground ? drawn : Math.min(Math.max(drawn, -up, 0), NEEDLE_PLACES - up, NEEDLE_PLACES);
    return { horizon: (frame - FRAME_LEVEL) * HORIZON_STEP, sun, frame, needle: NEEDLE_FROM + frame + place };
};

/** The view after one of the four buttons, or the same one where it goes no further. */
export const turned = (view: View, button: number): View => {
    const { horizon, sun, frame, needle } = view;
    switch (button) {
        case Button.frameUp:
            return frame >= FRAME_MOST
                ? view
                : { horizon: horizon + HORIZON_STEP, sun: sun - SUN_STEP, frame: frame + 1, needle: needle + 1 };
        case Button.frameDown:
            return frame <= 0 ? view : { horizon: horizon - HORIZON_STEP, sun: sun + SUN_STEP, frame: frame - 1, needle: needle - 1 };
        case Button.needleUp:
            return needle >= NEEDLE_FROM + frame + NEEDLE_PLACES ? view : { ...view, sun: sun + SUN_STEP, needle: needle + 1 };
        default:
            return needle <= NEEDLE_FROM + frame ? view : { ...view, sun: sun - SUN_STEP, needle: needle - 1 };
    }
};

/** Where a tile is, in degrees and minutes from the Observatory: north or south, and east or west. */
export const coordinatesOf = ({ x, y }: { x: number; y: number }): [string, string] => {
    const part = (tiles: number, ahead: string, behind: string): string => {
        const minutes = Math.floor((Math.abs(tiles) * MINUTES_PER_THOUSAND_TILES) / 1000);
        return `${Math.floor(minutes / 60)} degrees, ${minutes % 60} minutes ${tiles < 0 && minutes > 0 ? behind : ahead}`;
    };
    return [part(y - OBSERVATORY.y, 'North', 'South'), part(x - OBSERVATORY.x, 'East', 'West')];
};

const views = new WeakMap<Player, View>();

const pictureAt = (place: number): number => Math.min(FIRST_PICTURE + place, LAST_PICTURE);

const show = (player: Player, view: View): void => {
    views.set(player, view);
    const packets = player.outgoingPackets;
    packets.playWidgetAnimation(SCREEN, Part.frameBack, pictureAt(view.frame));
    packets.playWidgetAnimation(SCREEN, Part.frameFront, pictureAt(view.frame));
    packets.playWidgetAnimation(SCREEN, Part.needle, pictureAt(view.needle));
    packets.moveWidgetChild(SCREEN, Part.horizon, 0, view.horizon);
    packets.moveWidgetChild(SCREEN, Part.sun, 0, view.sun);
};

const underground = (player: Player): boolean => player.position.y > NORTHMOST_ABOVE_GROUND;

const lookThrough: itemInteractionActionHandler = ({ player }) => {
    player.interfaceState.openWidget(SCREEN, { slot: 'screen', multi: false });
    show(player, pickedUp(underground(player), random));
};

const works = ({ x, y, level }: { x: number; y: number; level: number }): boolean =>
    !NOWHERE.some(({ squares, row, levels }) => squares.includes(x >> 6) && row === y >> 6 && levels.includes(level));

const getLocation = (player: Player, view: View): void => {
    const give = (text: string): void => {
        player.interfaceState.closeAllSlots();
        void player.sendMessage(text, true);
    };
    if (![WATCH, CHART].every(key => player.inventory.has(key))) {
        give(`You need a watch and navigator's chart to work out your location.`);
        return;
    }
    if (underground(player)) {
        give(`You can't use the sextant underground.`);
        return;
    }
    if (!works(player.position)) {
        give(`The sextant doesn't seem to work here.`);
        return;
    }
    if (view.horizon !== 0) {
        player.sendMessage('You need to get the horizon in the middle of the eye piece.');
        return;
    }
    if (view.sun !== 0) {
        player.sendMessage('You need to get the sun in the middle of the eye piece.');
        return;
    }
    // On film: video YT_tGdVMjGs, 26 November 2006, at 1:45
    const [latitude, longitude] = coordinatesOf(player.position);
    player.sendMessage('The sextant displays:');
    player.sendMessage(latitude);
    player.sendMessage(longitude);
    player.interfaceState.closeAllSlots();
    void player.sendMessage([latitude, longitude], true);
};

const pressed: buttonActionHandler = ({ player, buttonId }) => {
    const view = views.get(player);
    if (!view) {
        return;
    }
    if (buttonId === Button.getLocation) {
        getLocation(player, view);
        return;
    }
    const next = turned(view, buttonId);
    if (next !== view) {
        show(player, next);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:sextant',
    hooks: [
        { type: 'item_interaction', itemIds: SEXTANT, widgets: widgets.inventory, options: 'look through', handler: lookThrough },
        { type: 'button', widgetId: SCREEN, buttonIds: Object.values(Button), handler: pressed },
    ],
};

export default plugin;
