import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { type Area, type MoreChunks, areaContains, chunksAround } from '@engine/world/map/area';
import { cutOut } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import type { Subscription } from 'rxjs';
import { v4 } from 'uuid';

/**
 * A private copy of a place, for one player: the same tiles, objects and collision as the world, in a world instance
 * of its own. Or a place that is nowhere in the world: an instance with a map of its own (`instance`), which others may share. Nobody outside sees the player, and the player sees nobody outside: no other players, none of the
 * shared NPCs, none of the shared world's changes to objects. NPCs spawned into `instance` are there for the
 * player alone, and fight, walk and chase on the real collision, since the copy stands where the place does. Beyond its
 * chunks the world lies empty, or there is nothing (`cut`).
 *
 * It closes, putting the player back in the shared world, on `close()` (back where they were when it opened), on
 * any teleport it did not make (the player arrives where the teleport takes them), on death (the respawn's
 * teleport), when the player walks out of its chunks unless it is sealed, and on logout (saved where they were when
 * it opened). `onClose` hears why.
 */
export interface Arena {
    readonly instance: WorldInstance;
    /** The tiles the copy covers: whole chunks around where it opened. */
    readonly bounds: Area;
    readonly open: boolean;
    /** Where the player comes back from a death here, and is put on close(): where they stood when it opened, or `returnTo`. */
    readonly returnPosition: Position;
    /** The NPC that keeps what the player loses dying here, until they ask for it; none means a death costs nothing. */
    readonly keeper: string | null;
    /** What a death here costs, when no keeper takes it: nothing (`free`), or what any death costs (`ordinary`). */
    readonly death: ArenaDeath;
    /** The player is dying here: the respawn's teleport that follows closes the arena as a death. */
    markDying(): void;
    /** Calls the listener once, when the arena closes, with the reason. */
    onClose(listener: (reason: ArenaCloseReason) => void): void;
    /** Where a world position is inside the copy, and back. The copy stands where the place does. */
    toArena(position: Position): Position;
    fromArena(position: Position): Position;
    close(): void;
}

export type ArenaCloseReason = 'closed' | 'teleport' | 'death' | 'walked-out' | 'logout';

/**
 * What dying in an arena costs: `free`, nothing (a saga's boss); `ordinary`, what dying anywhere costs (a classic
 * quest's fight, as in 2006): the kept items stay, the rest fall in the shared world on the tile of the death, and the
 * player comes back where any death brings them.
 */
export type ArenaDeath = 'free' | 'ordinary';

export interface ArenaOptions {
    /** The middle of the copy. The player is moved to this tile inside it, unless `entrance` says another. */
    around: Position;
    /** Where the player stands as it opens. */
    entrance?: Position;
    /** An instance that has a map of its own ({@link WorldInstance.composeMap}): the arena is that map, and not a copy of the world. */
    instance?: WorldInstance;
    /** Where the player comes out, by `close()`, a death or a logout: where they stood when it opened, unless said. */
    returnTo?: Position;
    /** How many chunks (8 tiles) the copy reaches past the middle one, each way. 1 makes a 24-tile square. */
    radiusChunks?: number;
    /** More chunks on some sides than on others. */
    more?: MoreChunks;
    /** The tiles of the copy, on whole chunks, instead of those about its middle; every floor of them, unless it names one. */
    within?: Area;
    /**
     * The place ends at the copy's edge, and above so many floors of it: the player sees nothing of the world beyond. Without it they
     * see it lie there, empty.
     */
    cut?: number;
    /** A sealed arena cannot be walked out of: a step past its edge puts the player back on the last tile inside. */
    sealed?: boolean;
    /**
     * An NPC config key: the NPC that keeps what the player loses if they die here, to hand back when they next talk
     * to it. Without one, a death here costs nothing. Either way the player comes back where the arena opened.
     */
    keeper?: string;
    /** What a death here costs when there is no keeper: free unless said. */
    death?: ArenaDeath;
}

const CHUNK = 8;

class PrivateArena implements Arena {
    public readonly instance: WorldInstance;
    public readonly bounds: Area;
    public readonly keeper: string | null;
    public readonly death: ArenaDeath;
    private readonly start: Position;
    private readonly walked: Subscription;
    private readonly listeners: Array<(reason: ArenaCloseReason) => void> = [];
    private lastInside: Position;
    private dying = false;
    private closed = false;

    public constructor(
        private readonly player: Player,
        options: ArenaOptions,
    ) {
        const around = options.around;
        this.start = (options.returnTo ?? player.position).copy();
        this.keeper = options.keeper ?? null;
        this.death = options.death ?? 'free';
        this.instance = options.instance ?? new WorldInstance(`arena:${player.username}:${v4()}`);
        const map = this.instance.map;
        this.bounds = map
            ? { x: map.at.x, y: map.at.y, w: map.width * CHUNK, h: map.depth * CHUNK }
            : (options.within ?? chunksAround(around, options.radiusChunks ?? 1, options.more));

        if (!map && options.cut) {
            this.instance.cutOut = cutOut(this.bounds, options.cut);
        }
        player.instance = this.instance;
        this.lastInside = options.entrance?.copy() ?? new Position(around.x, around.y, around.level);
        player.teleport(this.lastInside.copy());
        player.refreshChunks();

        this.walked = player.walkingQueue.movementEvent.subscribe(position => {
            if (areaContains(this.bounds, position)) {
                this.lastInside = position.copy();
            } else if (options.sealed) {
                // Put back inside without leaving: a teleport the arena makes itself
                player.teleport(this.lastInside.copy(), true, true);
            } else {
                this.leave('walked-out');
            }
        });
    }

    public get open(): boolean {
        return !this.closed;
    }

    public onClose(listener: (reason: ArenaCloseReason) => void): void {
        this.listeners.push(listener);
    }

    public markDying(): void {
        this.dying = true;
    }

    public toArena(position: Position): Position {
        return position.copy();
    }

    public fromArena(position: Position): Position {
        return position.copy();
    }

    /**
     * Not out of a death: one who is dying there would die outside, where a death costs what any does, and the arena's own is over. The death
     * takes them out itself; one that does not, for they come back to life inside, is waited for.
     */
    public close(): void {
        if (this.player.lock.has('death')) {
            this.closeAfterDeath().catch(error => logger.error('Error closing an arena after a death', error));
            return;
        }
        if (this.leave('closed')) {
            this.player.teleport(this.start);
        }
    }

    private async closeAfterDeath(): Promise<void> {
        while (this.open && this.player.lock.has('death')) {
            await activeWorld.ticks(1);
        }
        if (this.open) {
            this.close();
        }
    }

    /**
     * Puts the player back in the shared world, where they stand; for a teleport out, the teleport moves them on.
     * Returns whether the arena was still open.
     */
    public leave(reason: ArenaCloseReason): boolean {
        if (this.closed) {
            return false;
        }
        this.closed = true;
        const why = reason === 'teleport' && this.dying ? 'death' : reason;
        this.walked.unsubscribe();
        this.player.leftArena(this);
        // Leaving the instance empty also removes the NPCs that were spawned into it
        this.player.instance = activeWorld.globalInstance;
        this.player.updateFlags.mapRegionUpdateRequired = true;
        this.player.refreshChunks();
        for (const listener of this.listeners) {
            listener(why);
        }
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
