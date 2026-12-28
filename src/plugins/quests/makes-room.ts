import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { walkOver } from '@plugins/skills/agility/obstacles';
import { isStillThere } from './waits-there';

const ASIDE = [
    [0, 1],
    [-1, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
    [0, -1],
] as const;

/** Nobody needs so long who can step off at all. */
const TRIES = 5;

/**
 * Has whoever stands on a tile step off it, to a free one beside it, before a script sets somebody there: of two on one tile the client draws
 * only the one it knew first. Settles once the tile is free, at once if it is: set them there then and no sooner, for a tile that two have
 * shared is open to anybody who wanders as soon as one of them has left it.
 *
 * For somebody who stands and speaks, not for a monster that will fight: that steps off by itself, and the game leaves the player where they are
 * (Count Draynor on the film 67aR5-_INcU, 28 November 2006, 1:14.9 to 1:16.2).
 */
export const makesRoomAt = async (tile: Position, { instance }: Player): Promise<void> => {
    const { instanceId } = instance;
    const beside = ASIDE.map(([dx, dy]) => new Position(tile.x + dx, tile.y + dy, tile.level));
    for (let tries = 0; tries < TRIES; tries++) {
        const about = [...activeWorld.findNearbyNpcs(tile, 5, instanceId), ...activeWorld.findNearbyPlayers(tile, 5, instanceId)];
        const there = about.filter(({ position }) => position.equals(tile));
        if (!there.length) {
            return;
        }
        const taken = new Set(about.map(({ position }) => position.key));
        for (const actor of there) {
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
                void walkOver(actor, aside.x - tile.x, aside.y - tile.y);
            }
        }
        await activeWorld.ticks(1);
    }
};

/** The same for the player themselves; and whether they may be set there now: not if they have gone, or been taken, from where they stood meanwhile. */
export const makesRoomFor = async (player: Player, tile: Position): Promise<boolean> => {
    const stood = player.position.copy();
    await makesRoomAt(tile, player);
    return isStillThere(player, stood);
};
