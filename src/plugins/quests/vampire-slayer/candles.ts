import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import { randomBetween } from '@engine/util/rng';
import type { Area } from '@engine/world/map/area';

/**
 * The candles on the floor of Draynor Manor's crypt, which burn the feet of whoever crosses one of their four clusters:
 * a video uploaded 21 October 2006 (LfUTWKG5Ey4, 2:26 and 2:43) has the line, "Ow!" and "Eeek!", before the coffin is
 * opened too; one of 10 September 2006 (tNKmQDNKR3Y, 0:12 and 0:40) has "Oooch!" and "Gah!". A cluster burns at its
 * middle, draynor_candles_1 (11472) in the 435 map, and 2009scape has the same four tiles; the first video's player
 * stands on the edge of one unharmed.
 */
// UNVERIFIED (CQ-25): that it does no damage (neither video shows a hitsplat, at some two stills a second), comes each
// time a middle is stepped on, and picks its shout at random (2009scape). A closer video would settle it.
const CLUSTERS = [
    { x: 3076, y: 9772 },
    { x: 3079, y: 9772 },
    { x: 3075, y: 9778 },
    { x: 3080, y: 9778 },
];
export const CANDLES: Area[] = CLUSTERS.map(({ x, y }) => ({ x, y, w: 1, h: 1, level: 0 }));
const SHOUTS = ['Ow!', 'Eeek!', 'Oooch!', 'Gah!'];

export const burnFeet: areaEnterActionHandler = ({ player, teleporting }) => {
    if (teleporting) {
        return;
    }
    player.sendMessage('The candles burn your feet!');
    player.overhead(SHOUTS[randomBetween(0, SHOUTS.length - 1)]);
};
