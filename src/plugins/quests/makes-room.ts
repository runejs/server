import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { walkOver } from '@plugins/skills/agility/obstacles';

const ASIDE = [
    [0, 1],
    [-1, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
    [0, -1],
] as const;

/**
 * Has whoever stands on a tile step off it, to a free one beside it, before a script sets somebody there: of two on one tile the client draws
 * only the one it knew first. Settles once a player among them has stepped; the others do so in their next turn.
 */
export const makesRoomAt = async (tile: Position, { instance }: Player): Promise<void> => {
    const { instanceId } = instance;
    const about = [...activeWorld.findNearbyNpcs(tile, 5, instanceId), ...activeWorld.findNearbyPlayers(tile, 5, instanceId)];
    const taken = new Set(about.map(({ position }) => position.key));
    const free = ASIDE.map(([dx, dy]) => new Position(tile.x + dx, tile.y + dy, tile.level)).filter(
        beside => !taken.has(beside.key) && hasLineOfWalk(tile, beside, instance),
    );
    for (const actor of about.filter(({ position }) => position.equals(tile))) {
        const aside = free.shift();
        if (!aside) {
            return;
        }
        if (isNpc(actor)) {
            // walkTo stops beside where it is sent, and he stands beside it already
            actor.pathfinding.walkTo(aside, { pathingSearchRadius: 2 });
        } else if (isPlayer(actor)) {
            await walkOver(actor, aside.x - tile.x, aside.y - tile.y);
        }
    }
};
