import { readLandscapeFile, readMapFile } from '@engine/cache/map-square-files';
import { logger } from '@runejs/common';
import type { LandscapeFile, LandscapeObject, MapFile } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
import { Position } from '../position';
import { Chunk } from './chunk';

export class Tile {
    public settings: number = 0;
    public blocked: boolean = false;
    public bridge: boolean = false;

    public constructor(
        public x: number,
        public y: number,
        public level: number,
        settings?: number,
    ) {
        if (settings) {
            this.setSettings(settings);
        }
    }

    public setSettings(settings: number): void {
        this.settings = settings;
        this.blocked = (this.settings & 0x1) === 1;
        this.bridge = (this.settings & 0x2) === 2;
    }
}

/**
 * How many chunks either way of a player's own their client is kept in step with, as far as its map goes (Lost City 377,
 * BuildArea.rebuildZones: seven by seven zones). Jagex's client draws 25 tiles far, ours by its GPU renderer all of its map: what lies
 * further off than this is seen to change as one walks up to it.
 */
export const SURROUNDING_CHUNK_RADIUS = 3;

export interface MapRegion {
    objects: LandscapeObject[];
    mapFile: MapFile;
}

/**
 * Controls all of the game world's map chunks.
 */
export class ChunkManager {
    public readonly regionMap: Map<string, MapRegion> = new Map<string, MapRegion>();
    private readonly chunkMap: Map<string, Chunk>;

    public constructor() {
        this.chunkMap = new Map<string, Chunk>();
    }

    public getTile(position: Position): Tile {
        const chunkX = position.chunkX + 6;
        const chunkY = position.chunkY + 6;
        const mapRegionX = Math.floor(chunkX / 8);
        const mapRegionY = Math.floor(chunkY / 8);
        const mapWorldPositionX = (mapRegionX & 0xff) * 64;
        const mapWorldPositionY = mapRegionY * 64;
        // Before it is asked: the first tile of a square not loaded yet would answer as open ground
        this.registerMapRegion(mapRegionX, mapRegionY);
        const regionSettings = this.regionMap.get(`${mapRegionX},${mapRegionY}`)?.mapFile?.tileSettings;

        if (!regionSettings) {
            return new Tile(position.x, position.y, position.level);
        }

        const tileX = position.x - mapWorldPositionX;
        const tileY = position.y - mapWorldPositionY;
        const tileLevel = position.level;
        let tileSettings = regionSettings[tileLevel][tileX][tileY];

        if (tileLevel < 3) {
            // Check for a bridge tile above the active tile
            const tileAboveSettings = regionSettings[tileLevel + 1][tileX][tileY];
            if ((tileAboveSettings & 0x2) === 2) {
                // Bridges are stored one level above where they are walked, so it is the bridge's own floor that counts here, blocked or
                // not, and never the water under it (the client's Landscape.createRegion marks a bridge's blocked tile a level down)
                tileSettings = tileAboveSettings & 0x1;
            }
        }

        return new Tile(position.x, position.y, tileLevel, tileSettings);
    }

    /**
     * Map squares that cannot be loaded, each tried once: void squares the cache does not have (beyond the map's
     * edge, where a wall on a square's border still marks the tile past it), and squares whose files fail to decode.
     * Their tiles answer as empty ground.
     */
    private readonly unloadableRegions = new Set<string>();

    public registerMapRegion(mapRegionX: number, mapRegionY: number): void {
        const key = `${mapRegionX},${mapRegionY}`;

        if (this.regionMap.has(key) || this.unloadableRegions.has(key)) {
            // Map region already registered, or known to have nothing to load
            return;
        }

        let mapFile: MapFile | null = null;
        let landscapeFile: LandscapeFile | null = null;

        try {
            mapFile = readMapFile(filestore, mapRegionX, mapRegionY);
        } catch (error) {
            this.unloadableRegions.add(key);
            logger.error(`Error decoding map file ${mapRegionX},${mapRegionY}`);
            return;
        }
        if (!mapFile) {
            // Not in the cache: a void square, nothing to stand on and nothing placed there
            this.unloadableRegions.add(key);
            logger.debug(`Map square ${mapRegionX},${mapRegionY} is not in the cache: void.`);
            return;
        }
        try {
            landscapeFile = readLandscapeFile(filestore, mapRegionX, mapRegionY);
        } catch (error) {
            logger.error(`Error decoding landscape file ${mapRegionX},${mapRegionY}`);
        }

        if (!landscapeFile) {
            this.unloadableRegions.add(key);
            logger.error(`No decoded landscape file ${mapRegionX},${mapRegionY}`);
            return;
        }

        const region: MapRegion = { mapFile, objects: landscapeFile?.landscapeObjects || [] };

        this.regionMap.set(key, region);
        this.registerObjects(region.objects, mapFile);
    }

    public registerObjects(objects: LandscapeObject[], mapFile: MapFile): void {
        if (!objects || objects.length === 0) {
            return;
        }

        const mapWorldPositionX = (mapFile.regionX & 0xff) * 64;
        const mapWorldPositionY = mapFile.regionY * 64;

        for (const object of objects) {
            const position = new Position(object.x, object.y, object.level);
            const localX = object.x - mapWorldPositionX;
            const localY = object.y - mapWorldPositionY;

            // An object over a bridge belongs a level down, as the client places its collision: only level 1's bridge
            // flag says so (the client's tile_flags[1]); the same flag on another level is something else (the Barrows
            // tunnels carry it on level 0, and lowering by it put their doors on level -1, where nothing found them)
            if ((mapFile.tileSettings[1][localX][localY] & 0x2) === 2) {
                position.move(object.x, object.y, object.level - 1);
            }

            this.getChunkForWorldPosition(position).setFilestoreLandscapeObject(object);
        }
    }

    public getSurroundingChunks(chunk: Chunk, radius: number = SURROUNDING_CHUNK_RADIUS): Chunk[] {
        const chunks: Chunk[] = [];

        const mainX = chunk.position.x;
        const mainY = chunk.position.y;
        const level = chunk.position.level;

        for (let x = mainX - radius; x <= mainX + radius; x++) {
            for (let y = mainY - radius; y <= mainY + radius; y++) {
                chunks.push(this.getChunk({ x, y, level }));
            }
        }

        return chunks;
    }

    /**
     * Given a world Position, return the region ID that it is contained within.
     * @param position The position to use
     */
    public getRegionIdForWorldPosition(position: Position): number {
        return ((position.x >> 6) << 8) + (position.y >> 6);
    }

    public getChunkForWorldPosition(position: Position): Chunk {
        return this.getChunk({ x: position.chunkX, y: position.chunkY, level: position.level });
    }

    public getChunk(position: Position | { x: number; y: number; level: number }): Chunk {
        if (!(position instanceof Position)) {
            position = new Position(position.x, position.y, position.level);
        }

        const pos = position as Position;
        if (this.chunkMap.has(pos.key)) {
            // using ! here because we know it exists
            return this.chunkMap.get(pos.key)!;
        } else {
            const chunk = new Chunk(pos);
            this.chunkMap.set(pos.key, chunk);
            chunk.registerMapRegion();
            return chunk;
        }
    }
}
