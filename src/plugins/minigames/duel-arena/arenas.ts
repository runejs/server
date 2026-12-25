import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';
import { decodeCoord } from '@plugins/combat/core/areas';

/**
 * The places of the Duel Arena. The rings are Lost City 377's (duelarena.dbrow), held to the 435's own map: the trapdoors stand
 * at the middle of each one's two short sides. Jagex's manual: "There are six arenas".
 */
const area = (from: string, to: string): Area => {
    const low = decodeCoord(from);
    const high = decodeCoord(to);
    return { x: low.x, y: low.y, w: high.x - low.x + 1, h: high.y - low.y + 1, level: low.level };
};

export const PLAIN_RINGS: readonly Area[] = [
    area('0_52_50_5_44', '0_52_50_29_58'),
    area('0_52_50_36_25', '0_52_50_60_39'),
    area('0_52_50_5_6', '0_52_50_29_20'),
];

export const OBSTACLE_RINGS: readonly Area[] = [
    area('0_52_50_36_44', '0_52_50_60_58'),
    area('0_52_50_5_25', '0_52_50_29_39'),
    area('0_52_50_36_6', '0_52_50_60_20'),
];

export const RINGS: readonly Area[] = [...PLAIN_RINGS, ...OBSTACLE_RINGS];

/**
 * The walkways, the hospital and the ground about them; the rings lie in the middle of it.
 * UNVERIFIED (DA-9): the edges are Lost City 377's. They leave out the scoreboard by the way in (3319, 3227), which Jagex's manual has "in the
 * duel arena challenging area". A film of 2005-07 with the board and the corner of the screen in one picture would settle it.
 */
export const GROUNDS: Area = area('0_52_50_0_3', '0_53_51_1_61');

/** Where both come to after a duel (on film: video QggKGBAl_X8, 23 February 2007, at 1:51; the tiles are Lost City 377's). */
export const HOSPITAL: Area = area('0_52_51_27_3', '0_52_51_51_15');

const within = (areas: readonly Area[], position: Position): boolean => areas.some(one => areaContains(one, position));

export const inRing = (position: Position): boolean => within(RINGS, position);

/** Whether one may challenge from here: "where the battle axe shows", and in no ring (Jagex's manual; on film). */
export const inChallengeArea = (position: Position): boolean => areaContains(GROUNDS, position) && !inRing(position);
