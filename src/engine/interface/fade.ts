import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Full-screen black overlays in the 435 cache, lightest first: widgets 97, 98 and 96 are a black rectangle over the
 * game view at transparency 200, 150 and 50 (255 is clear), and 317 is solid black. Shown one after another as the
 * walkable screen overlay, they fade the game view out; backwards, they fade it in.
 */
const FADE_STEPS = [97, 98, 96];
const BLACK = 317;

/**
 * Fades the game view to black over the next few ticks, one step a tick, and leaves it black. The player can still
 * act; it is a picture, not a modal interface. Paced by the world's clock, so a delay or an open dialogue does not
 * hold it up.
 */
export const fadeOut = async (player: Player, ticksPerStep: number = 1): Promise<void> => {
    for (const step of [...FADE_STEPS, BLACK]) {
        player.interfaceState.openScreenOverlayWidget(step);
        await activeWorld.ticks(ticksPerStep);
    }
};

/**
 * Fades the game view back in from black, one step a tick, and removes the overlay.
 */
export const fadeIn = async (player: Player, ticksPerStep: number = 1): Promise<void> => {
    for (const step of [...FADE_STEPS].reverse()) {
        player.interfaceState.openScreenOverlayWidget(step);
        await activeWorld.ticks(ticksPerStep);
    }
    player.interfaceState.closeScreenOverlayWidget();
};

/**
 * Leaves the game view darkened at a level, for darkness that lasts (a cave, a snuffed candle): 0 is none, 1 to 3
 * are the fade's steps from lightest, and 4 is black.
 */
export const setDarkness = (player: Player, level: 0 | 1 | 2 | 3 | 4): void => {
    if (level === 0) {
        player.interfaceState.closeScreenOverlayWidget();
        return;
    }
    player.interfaceState.openScreenOverlayWidget([...FADE_STEPS, BLACK][level - 1]);
};
