import type { Shake, Step, Tile } from './schema';

type ShakeAxis = Shake['axis'];

/**
 * RuneScript's camera commands as cutscene steps, taking the script's own arguments, so a cutscene ported from Lost
 * City's or 2004scape's scripts keeps their numbers one for one:
 *
 * - `cam_moveto(coord, height, rate, rate2)` and `cam_lookat(coord, height, rate, rate2)`: the server sends the tile
 *   (local to the loaded region), the height and the two rates, which the client reads as our `speed`'s `base` and
 *   `scale` (engine-377's CAM_MOVETO and CAM_LOOKAT). A `rate2` of 100 or more is at once, and the client keeps
 *   both rates for the turns after (client Game.java:1158-1260), so they are kept too; only 0 and 100, what a step
 *   without a speed sends, is left out.
 * - `cam_shake(axis, random, amplitude, rate)`: CAM_SHAKE's type, jitter, amplitude and frequency.
 * - `cam_reset`: the player's own camera back.
 */

/** A RuneScript coordinate literal, `level_mx_mz_lx_lz` (map square, then the tile within it), as a tile. */
export const rsCoord = (literal: string): Tile => {
    const parts = literal.split('_').map(Number);
    if (parts.length !== 5 || parts.some(part => !Number.isInteger(part) || part < 0)) {
        throw new Error(`${literal} is not a RuneScript coordinate (level_mx_mz_lx_lz)`);
    }
    const [level, mx, mz, lx, lz] = parts;
    if (level > 3 || lx > 63 || lz > 63) {
        throw new Error(`${literal} is not a RuneScript coordinate: level 0-3, tiles 0-63 within the square`);
    }
    return { x: mx * 64 + lx, y: mz * 64 + lz, level };
};

/**
 * The client's camera rates. A `rate2` of 100 or more moves at once with the rates kept; a step without a speed sends
 * 0 and 100, so those are left out.
 */
const speed = (rate: number, rate2: number) => (rate === 0 && rate2 === 100 ? {} : { speed: { base: rate, scale: rate2 } });

const target = (coord: string | Tile, height: number) => {
    const tile = typeof coord === 'string' ? rsCoord(coord) : coord;
    return { x: tile.x, y: tile.y, height };
};

export const camMoveTo = (at: number, coord: string | Tile, height: number, rate: number, rate2: number): Step => ({
    at,
    camera: { moveTo: target(coord, height), ...speed(rate, rate2) },
});

export const camLookAt = (at: number, coord: string | Tile, height: number, rate: number, rate2: number): Step => ({
    at,
    camera: { lookAt: target(coord, height), ...speed(rate, rate2) },
});

/** CAM_SHAKE's type is the client's axis: 0 x, 1 height, 2 y, 3 yaw, 4 pitch. */
const SHAKE_AXES: ShakeAxis[] = ['x', 'height', 'y', 'yaw', 'pitch'];

export const camShake = (at: number, axis: number, random: number, amplitude: number, rate: number): Step => {
    const name = SHAKE_AXES[axis];
    if (!name) {
        throw new Error(`cam_shake axis ${axis} is not one of the client's 0-4`);
    }
    return { at, shake: { axis: name, jitter: random, amplitude, frequency: rate } };
};

export const camReset = (at: number): Step => ({ at, camera: 'reset' });
