import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { type SearchMemory, searchMemory } from './search-memory';

/** The highest map level; a level above it does not exist. */
const TOP_LEVEL = 3;

/** A tile no step may enter, whatever the mask: where the map holds no flags for it. */
const CLOSED = -1;

/** The map settings' blocked floor and bridge bits. */
const BLOCKED = 0x1;
const BRIDGE = 0x2;

/** The collision flag of a tile no one walks onto, as the client marks blocked floor. */
const BLOCKED_FLOOR = 0x200000;

interface ChunkFlags {
    insetX: number;
    insetY: number;
    instanced: (number | null)[][];
    global: (number | null)[][];
}

/**
 * The collision flags one route search reads, each tile's read from the map once, on first use: a search asks of a
 * tile up to eight times over, and the map's own lookups (a chunk by its key, then the instance's copy) are costly
 * for each. What a tile holds is what `Pathfinding.movementPermitted` reads: the instance's own flags where it has
 * set them, the world's otherwise, and no way in at all where the world holds none.
 *
 * Two readings of a tile, both of which refuse blocked floor (water) as the walk does: on the walker's level, and as the
 * corner of a diagonal step, which reads the level above where that is a bridge (`Pathfinding.findLocalCornerChunk`).
 */
export class SearchFlags {
    private readonly onLevel: Int32Array;
    private readonly asCorner: Int32Array;
    /** Bit 1: `onLevel` read; bit 2: `asCorner` read. */
    private readonly read: Uint8Array;
    private readonly chunks = new Map<number, ChunkFlags>();
    private readonly regions = new Map<number, Uint8Array[][]>();

    public constructor(
        private readonly instance: WorldInstance,
        private readonly lowestX: number,
        private readonly lowestY: number,
        private readonly size: number,
        private readonly level: number,
        memory: SearchMemory = searchMemory(size),
    ) {
        this.onLevel = memory.onLevel;
        this.asCorner = memory.asCorner;
        this.read = memory.read;
        this.read.fill(0, 0, size * size);
    }

    /** Whether a step may enter the tile on the walker's level, as tested against `mask`. */
    public open(x: number, y: number, mask: number): boolean {
        return (this.flagsOnLevel(x, y) & mask) === 0;
    }

    /** Whether the corner of a diagonal step lets it pass, as tested against `mask`. */
    public cornerOpen(x: number, y: number, mask: number): boolean {
        return (this.flagsAsCorner(x, y) & mask) === 0;
    }

    private flagsOnLevel(x: number, y: number): number {
        const index = this.indexOf(x, y);
        if (index === -1) {
            return this.onLevelFlags(x, y);
        }
        if ((this.read[index] & 1) === 0) {
            this.onLevel[index] = this.onLevelFlags(x, y);
            this.read[index] |= 1;
        }
        return this.onLevel[index];
    }

    /**
     * A tile's flags on the walker's level, and blocked floor as a flag: the collision map does not hold it, but the
     * walk refuses it (`Pathfinding.canMoveTo`), as the client's own map does.
     */
    private onLevelFlags(x: number, y: number): number {
        return this.readTile(x, y, this.level) | (this.blockedAt(x, y, this.level) ? BLOCKED_FLOOR : 0);
    }

    private flagsAsCorner(x: number, y: number): number {
        const index = this.indexOf(x, y);
        if (index === -1) {
            return this.cornerFlags(x, y);
        }
        if ((this.read[index] & 2) === 0) {
            this.asCorner[index] = this.cornerFlags(x, y);
            this.read[index] |= 2;
        }
        return this.asCorner[index];
    }

    /** A corner's flags, blocked floor among them: whoever steps diagonally past water would set a foot in it. */
    private cornerFlags(x: number, y: number): number {
        return this.readTile(x, y, this.cornerLevel(x, y)) | (this.blockedAt(x, y, this.level) ? BLOCKED_FLOOR : 0);
    }

    /** A bridge is mapped a level above where it is walked: its corners are read there. */
    private cornerLevel(x: number, y: number): number {
        if (this.level >= TOP_LEVEL) {
            return this.level;
        }
        return this.bridgeAt(x, y, this.level + 1) ? this.level + 1 : this.level;
    }

    /** Whether the tile is a bridge, as `ChunkManager.getTile` reads it. */
    private bridgeAt(x: number, y: number, level: number): boolean {
        return (this.tileSettings(x, y, level) & BRIDGE) === BRIDGE;
    }

    /** Whether the tile is blocked floor (water, say), as `ChunkManager.getTile` reads it. */
    private blockedAt(x: number, y: number, level: number): boolean {
        return (this.tileSettings(x, y, level) & BLOCKED) === BLOCKED;
    }

    /**
     * The tile's map settings as `ChunkManager.getTile` gives them: under a bridge its own floor's, blocked or not, in the
     * place of what it goes over. The region's settings are found once a search; one not loaded yet goes through getTile
     * itself, which loads it.
     */
    private tileSettings(x: number, y: number, level: number): number {
        const regionX = x >> 6;
        const regionY = y >> 6;
        const key = regionX * 0x10000 + regionY;
        let settings = this.regions.get(key);
        if (settings === undefined) {
            settings = activeWorld.chunkManager.regionMap.get(`${regionX},${regionY}`)?.mapFile?.tileSettings;
            if (!settings) {
                return activeWorld.chunkManager.getTile(new Position(x, y, level))?.settings ?? 0;
            }
            this.regions.set(key, settings);
        }
        const localX = x - (regionX & 0xff) * 64;
        const localY = y - regionY * 64;
        if (level < TOP_LEVEL && (settings[level + 1][localX][localY] & BRIDGE) === BRIDGE) {
            return settings[level + 1][localX][localY] & BLOCKED;
        }
        return settings[level][localX][localY];
    }

    private indexOf(x: number, y: number): number {
        const dx = x - this.lowestX;
        const dy = y - this.lowestY;
        return dx < 0 || dy < 0 || dx >= this.size || dy >= this.size ? -1 : dx * this.size + dy;
    }

    private readTile(x: number, y: number, level: number): number {
        const chunk = this.chunkFlags(x, y, level);
        try {
            // Both read, as movementPermitted reads both: a tile out of either map's bounds lets no step in
            const instanced = chunk.instanced[x - chunk.insetX][y - chunk.insetY];
            const global = chunk.global[x - chunk.insetX][y - chunk.insetY];
            if (instanced !== null) {
                // An unset entry in the instance's copy reads as no flags at all, as movementPermitted reads it
                return instanced | 0;
            }
            return global === null ? CLOSED : global | 0;
        } catch {
            return CLOSED;
        }
    }

    private chunkFlags(x: number, y: number, level: number): ChunkFlags {
        const key = ((x >> 3) * 0x10000 + (y >> 3)) * 4 + level;
        let flags = this.chunks.get(key);
        if (!flags) {
            const global = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x, y, level));
            const instanced = this.instance.getInstancedChunk(global.position.x, global.position.y, global.position.level);
            flags = {
                insetX: global.collisionMap.insetX,
                insetY: global.collisionMap.insetY,
                instanced: instanced.collisionMap.adjacency,
                global: global.collisionMap.adjacency,
            };
            this.chunks.set(key, flags);
        }
        return flags;
    }
}
