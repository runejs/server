import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import type { Subscription } from 'rxjs';
import { v4 } from 'uuid';

/**
 * A private copy of a place, for one player: the same tiles, objects and collision as the world, in a world instance
 * of its own. Nobody outside sees the player, and the player sees nobody outside: no other players, none of the
 * shared NPCs, none of the shared world's changes to objects. NPCs spawned into `instance` are there for the
 * player alone, and fight, walk and chase on the real collision, since the copy stands where the place does.
 *
 * It closes, putting the player back in the shared world, on `close()` (back where they were when it opened), on
 * any teleport it did not make (the player arrives where the teleport takes them; a death's respawn is one), when
 * the player walks out of its chunks, and on logout (saved where they were when it opened).
 */
export interface Arena {
    readonly instance: WorldInstance;
    /** The tiles the copy covers: whole chunks around where it opened. */
    readonly bounds: Area;
    readonly open: boolean;
    /** Where a world position is inside the copy, and back. The copy stands where the place does. */
    toArena(position: Position): Position;
    fromArena(position: Position): Position;
    close(): void;
}

export interface ArenaOptions {
    /** The middle of the copy. The player is moved to this tile inside it. */
    around: Position;
    /** How many chunks (8 tiles) the copy reaches past the middle one, each way. 1 makes a 24-tile square. */
    radiusChunks?: number;
}

const CHUNK = 8;

class PrivateArena implements Arena {
    public readonly instance: WorldInstance;
    public readonly bounds: Area;
    private readonly start: Position;
    private readonly walked: Subscription;
    private closed = false;

    public constructor(
        private readonly player: Player,
        options: ArenaOptions,
    ) {
        const radius = options.radiusChunks ?? 1;
        const around = options.around;
        this.start = player.position.copy();
        this.instance = new WorldInstance(`arena:${player.username}:${v4()}`);
        const chunkX = around.x >> 3;
        const chunkY = around.y >> 3;
        this.bounds = {
            x: (chunkX - radius) * CHUNK,
            y: (chunkY - radius) * CHUNK,
            w: (radius * 2 + 1) * CHUNK,
            h: (radius * 2 + 1) * CHUNK,
            level: around.level,
        };

        player.instance = this.instance;
        player.teleport(new Position(around.x, around.y, around.level));
        player.refreshChunks();

        this.walked = player.walkingQueue.movementEvent.subscribe(position => {
            if (!areaContains(this.bounds, position)) {
                this.leave();
            }
        });
    }

    public get open(): boolean {
        return !this.closed;
    }

    public toArena(position: Position): Position {
        return position.copy();
    }

    public fromArena(position: Position): Position {
        return position.copy();
    }

    public close(): void {
        if (this.leave()) {
            this.player.teleport(this.start);
        }
    }

    /**
     * Puts the player back in the shared world, where they stand; for a teleport out, the teleport moves them on.
     * Returns whether the arena was still open.
     */
    public leave(): boolean {
        if (this.closed) {
            return false;
        }
        this.closed = true;
        this.walked.unsubscribe();
        this.player.leftArena(this);
        // Leaving the instance empty also removes the NPCs that were spawned into it
        this.player.instance = activeWorld.globalInstance;
        this.player.updateFlags.mapRegionUpdateRequired = true;
        this.player.refreshChunks();
        return true;
    }

    /**
     * Where the player's save puts them: where they were before the arena opened.
     */
    public get returnPosition(): Position {
        return this.start.copy();
    }
}

/**
 * Opens a private copy of the place around `options.around` for the player, and moves them into it. A player in an
 * arena already leaves that one first.
 */
export const openArena = (player: Player, options: ArenaOptions): Arena => {
    player.arena?.close();
    const arena = new PrivateArena(player, options);
    player.enteredArena(arena);
    return arena;
};

export type { PrivateArena };
