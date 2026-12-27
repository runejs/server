import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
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
 *
 * For somebody who stands and speaks, not for a monster that will fight: that steps off by itself, and the game leaves the player where they are
 * (Count Draynor on the film 67aR5-_INcU, 28 November 2006, 1:14.9 to 1:16.2).
 */
export const makesRoomAt = async (tile: Position, { instance }: Player): Promise<void> => {
    const { instanceId } = instance;
    const about = [...activeWorld.findNearbyNpcs(tile, 5, instanceId), ...activeWorld.findNearbyPlayers(tile, 5, instanceId)];
    const taken = new Set(about.map(({ position }) => position.key));
    const beside = ASIDE.map(([dx, dy]) => new Position(tile.x + dx, tile.y + dy, tile.level));
    for (const actor of about.filter(({ position }) => position.equals(tile))) {
        // By the actor's own rule: slantwise past somebody nobody steps
        const aside = beside.find(to => !taken.has(to.key) && actor.pathfinding.canStep(tile, to));
        if (!aside) {
            continue;
        }
        taken.add(aside.key);
        if (isNpc(actor)) {
            // walkTo stops beside where it is sent, and he stands beside it already
            actor.pathfinding.walkTo(aside, { pathingSearchRadius: 2 });
        } else if (isPlayer(actor)) {
            await walkOver(actor, aside.x - tile.x, aside.y - tile.y);
        }
    }
};
