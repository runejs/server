import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { ScreenCover } from './interface-state';

/**
 * The game's own fade: a black model (item 4032, fade_to_black_inv in Lost City 377) in widget 120, whose only model is empty and
 * held at the item's own tilt, and an animation of its transparency that the client plays by itself. 1377 makes it opaque in
 * sixteen even steps of a tenth of a second, holds it for some fourteen seconds and lets go again; 1378 makes it clear in as many. A
 * film of 10 September 2006 lightens as evenly in as long (27RndYNyFeM, 7.8 to 9.8 seconds), and one of 3 November darkens so
 * (7J-eNJ66auE).
 */
const FADE_WIDGET = 120;
const FADE_MODEL_CHILD = 0;
const BLACK_MODEL_ITEM = 4032;
/**
 * Ten times as large as its own definition has it, as Lost City sends it (quest_mm.rs2, fade_out and fade_in): at its own size, 100, two
 * columns of the view stay lit at its left edge.
 */
const ITEM_ZOOM = 1000;
const TO_BLACK = 1377;
const FROM_BLACK = 1378;

/** The ticks after which a fade is through: its 1.6 seconds are over within the third. */
export const FADE_TICKS = 3;
/** The ticks after which the animation to black has let go again by itself: its 849 client cycles, thirty to a tick. */
export const LETS_GO_TICKS = 29;

const coverWithFade = (player: Player, animation: number) =>
    player.interfaceState.coverScreen(FADE_WIDGET, () => {
        player.outgoingPackets.setItemOnWidget(FADE_WIDGET, FADE_MODEL_CHILD, BLACK_MODEL_ITEM, ITEM_ZOOM);
        player.outgoingPackets.playWidgetAnimation(FADE_WIDGET, FADE_MODEL_CHILD, animation);
    });

/** Takes a fade off the screen after so many ticks, unless something else has been put over the view since, or it was lifted. */
const takeOffAfter = async (player: Player, cover: ScreenCover, ticks: number): Promise<void> => {
    await activeWorld.ticks(ticks);
    if (player.interfaceState.isCoveredBy(cover)) {
        player.interfaceState.uncoverScreen();
    }
};

/**
 * Darkens the game view evenly to black. The player can still act; it is a picture, not a modal interface. The client does it by
 * itself, so neither a delay nor an open dialogue holds it up. Settles when it is black.
 *
 * It is for a moment, to be ended with `lighten`. Should nobody do so, because whoever began it was cut off by a death, a teleport or a
 * fault, the client lets go of it by itself (`LETS_GO_TICKS`): no player is left in the dark. A dark that has to last longer, lines
 * read in it say, is `setDarkness(player, 4)` once this has settled.
 */
export const darken = async (player: Player): Promise<void> => {
    const cover = coverWithFade(player, TO_BLACK);
    void takeOffAfter(player, cover, LETS_GO_TICKS);
    await activeWorld.ticks(FADE_TICKS);
};

/** Brings the game view back evenly from black, and takes the overlay away. Settles when it is light. */
export const lighten = (player: Player): Promise<void> => takeOffAfter(player, coverWithFade(player, FROM_BLACK), FADE_TICKS);

/** Darkens the game view, and settles a tick after it is black: time to change what is behind it. */
export const fadeOut = async (player: Player): Promise<void> => {
    await darken(player);
    await activeWorld.ticks(1);
};

/** Brings the game view back from black. */
export const fadeIn = lighten;

/** From the view's starting to go dark until what is behind it changes. */
const HIDES_AFTER_TICKS = 2;

/**
 * Hides a change, a move to somewhere else say, behind a short dark: it is made two ticks into the darkening, which runs on to black
 * over it, and `darkFor` ticks later the light comes back; at 0 it does so from black at once. Settles as it starts to. Says whether
 * it was made: a player who has left the world meanwhile has nothing more happen to them here.
 */
export const hideInTheDark = async (player: Player, darkFor: number, change: () => void): Promise<boolean> => {
    void darken(player);
    await activeWorld.ticks(HIDES_AFTER_TICKS);
    if (!activeWorld.playerOnline(player)) {
        return false;
    }
    change();
    if (darkFor > 0) {
        await activeWorld.ticks(darkFor);
    }
    void lighten(player);
    return true;
};

/**
 * Full-screen black overlays in the 435 cache, for a darkness that lasts, lightest first: widgets 97, 98 and 96 are a black
 * rectangle over the game view at transparency 200, 150 and 50 (255 is clear), and 317 is solid black.
 */
const DARKNESS = [97, 98, 96, 317] as const;

/**
 * Leaves the game view darkened at a level, for darkness that lasts (a cave, a snuffed candle): 0 is none, 1 to 3
 * are ever darker, and 4 is black.
 */
export const setDarkness = (player: Player, level: 0 | 1 | 2 | 3 | 4): void => {
    if (level === 0) {
        player.interfaceState.uncoverScreen();
        return;
    }
    player.interfaceState.coverScreen(DARKNESS[level - 1]);
};
