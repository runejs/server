import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { WorldInstance } from '@engine/world/instances';
import { ComposedMap, LEVELS, type MapPiece, PIECE } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';

/**
 * A player's own house: an instance whose map is put together from the rooms of the game's two house squares (29,79 and 30,79 in the 435 cache),
 * where nothing else of the world is. So far everybody has the one a house begins as, a parlour and a garden (Jagex's manual, article 2556,
 * 1 November 2006), and nothing can be done in it.
 */

/** Where houses stand, each in an instance of its own: past the end of the game's map. */
const PLOT = { x: 6400, y: 6400 };
/** The pieces of a house's map each way: the client's whole view of thirteen. */
const PLOT_PIECES = 13;
/** The piece in the middle, where the garden with the portal is. */
const MIDDLE = 6;

const GRASS = { x: 1864, y: 5056 };
const GARDEN = { x: 1856, y: 5064 };
const PARLOUR = { x: 1856, y: 5112 };

/** Outside the portal of Rimmington, where a player's first house is. */
const RIMMINGTON = new Position(2954, 3224, 0);

const startingHouse = (): ComposedMap => {
    const pieces: (MapPiece | null)[][][] = Array.from({ length: LEVELS }, (_, level) =>
        Array.from({ length: PLOT_PIECES }, () =>
            Array.from({ length: PLOT_PIECES }, () => (level === 0 ? { from: { ...GRASS, level: 0 }, turn: 0 } : null)),
        ),
    );
    pieces[0][MIDDLE][MIDDLE] = { from: { ...GARDEN, level: 0 }, turn: 0 };
    pieces[0][MIDDLE][MIDDLE + 1] = { from: { ...PARLOUR, level: 0 }, turn: 0 };
    return new ComposedMap(PLOT, pieces);
};

export const openHouse = (player: Player): void => {
    const instance = new WorldInstance(`house:${player.username}`);
    instance.composeMap(startingHouse());
    openArena(player, {
        around: new Position(PLOT.x + MIDDLE * PIECE + 3, PLOT.y + MIDDLE * PIECE + 5, 0),
        instance,
        returnTo: RIMMINGTON,
    });
};
