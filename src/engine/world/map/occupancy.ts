/**
 * What stands on the tiles of an instance besides the map itself: 2004Scape's entity collision flags (rsmod's NPC and
 * PLAYER). Every NPC and player in the world marks the tiles it covers and clears them when it leaves, a step at a
 * time. Clearing takes the flag off the tile even when someone else still stands there, which is how NPCs come to
 * stack (rune-server 699367; research/MOVEMENT.md §4).
 */

/** Set by NPCs and by players; an NPC may not step onto it. */
export const OCCUPIED_BY_ACTOR = 1;
/** Set only by NPCs that block everyone (2004Scape's blockwalk=all); a player may not step onto it either. */
export const BLOCKS_PLAYERS = 2;

export class Occupancy {
    private readonly tiles = new Map<number, number>();

    private static key(x: number, y: number, level: number): number {
        return (level * 16384 + x) * 16384 + y;
    }

    public flags(x: number, y: number, level: number): number {
        return this.tiles.get(Occupancy.key(x, y, level)) ?? 0;
    }

    /** Marks the `size` by `size` tiles from (x, y) with `flags`. */
    public mark(x: number, y: number, level: number, size: number, flags: number): void {
        for (let dx = 0; dx < size; dx++) {
            for (let dy = 0; dy < size; dy++) {
                const key = Occupancy.key(x + dx, y + dy, level);
                this.tiles.set(key, (this.tiles.get(key) ?? 0) | flags);
            }
        }
    }

    /** Takes `flags` off the `size` by `size` tiles from (x, y), whoever else stands there. */
    public clear(x: number, y: number, level: number, size: number, flags: number): void {
        for (let dx = 0; dx < size; dx++) {
            for (let dy = 0; dy < size; dy++) {
                const key = Occupancy.key(x + dx, y + dy, level);
                const left = (this.tiles.get(key) ?? 0) & ~flags;
                if (left) {
                    this.tiles.set(key, left);
                } else {
                    this.tiles.delete(key);
                }
            }
        }
    }
}
