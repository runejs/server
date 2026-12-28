import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { climbsDownTo } from '@plugins/objects/dungeon-entrances/dungeon-ladders.plugin';
import { type PlaceTimer, placeTimer } from '@plugins/world/place-timer';
import { Stage, stageOf } from './stages';

/**
 * The ladder in the ring of stones, which comes for whoever has heard of the cave, then and ever after, and is everybody's while it stands.
 * It comes the tick after they are within two tiles, as in both recordings.
 * UNVERIFIED (CQ-115): how long it stands (Lost City has a note by its 200 that it might be wrong; in 1694 one stands there 143 ticks on).
 */
export const LADDER = 1765;
export const LADDER_AT = new Position(2561, 3222, 0);
const CENTREPIECE = 10;
/** Lost City 377 and two recordings alike (OSRS 1694 t6210, 1698 t1093). */
const TURNED = 1;
const NEAR = 2;
const RING: Area = { x: LADDER_AT.x - NEAR, y: LADDER_AT.y - NEAR, w: NEAR * 2 + 1, h: NEAR * 2 + 1, level: 0 };

const stands = ({ instance }: Player): boolean =>
    instance.getTileModifications(LADDER_AT).mods.spawnedObjects.some(({ objectId }) => objectId === LADDER);

const appears = (player: Player): number => {
    if (stageOf(player) >= Stage.looksForBlanket && !stands(player)) {
        player.sendMessage('A ladder mysteriously appears.');
        const { x, y, level } = LADDER_AT;
        const ladder = { objectId: LADDER, x, y, level, type: CENTREPIECE, orientation: TURNED };
        void player.instance.spawnTemporaryGameObject(ladder, LADDER_AT, standsFor(200));
    }
    return 1;
};

const timer: PlaceTimer = { from: RING, first: 1, comes: appears };
export const ladderHooks = placeTimer(timer);

export const climbsDown = climbsDownTo(new Position(2561, 9621, 0));
