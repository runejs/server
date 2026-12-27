import { findItem } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { activeWorld } from '@engine/world/index';
import type { Item } from '@engine/world/items/item';
import type { WorldItem } from '@engine/world/items/world-item';
import { SURROUNDING_CHUNK_RADIUS } from '@engine/world/map/chunk-manager';
import { CollisionMap } from '@engine/world/map/collision-map';
import type { ComposedMap, MapOfPieces } from '@engine/world/map/composed-map';
import { Occupancy } from '@engine/world/map/occupancy';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { World } from '@engine/world/world';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Additional configuration info for an item being spawned in an instance.
 */
interface ItemSpawnConfig {
    /**
     * optional] The original owner of the spawned item.
     */
    owner?: Player;

    /**
     * optional] When the spawned item should expire and de-spawn.
     */
    expires?: number;

    /**
     * [optional] When the item should re-spawn after being picked up.
     */
    respawns?: number;
}

/**
 * A game world chunk that is tied to a specific instance.
 */
/**
 * How long a dropped item stays visible only to the player who dropped it before everyone can see it.
 */
const OWNED_ITEM_REVEAL_TICKS = 100;

/**
 * Whether an item may change hands: only an item configured `tradable: false` may not.
 */
const isTradeable = (itemId: number): boolean => findItem(itemId)?.tradable !== false;

export interface InstancedChunk {
    /**
     * A specific instanced game chunk's collision map.
     */
    collisionMap: CollisionMap;

    /**
     * Tile modifications made to this instanced chunk.
     */
    mods: Map<string, TileModifications>;
}

/**
 * Modifications made to a single game tile within an instance.
 */
export class TileModifications {
    /**
     * New game objects that have been introduced to an instance.
     */
    public readonly spawnedObjects: LandscapeObject[] = [];

    /**
     * Cache/standard game objects that have been hidden from an instance.
     */
    public readonly hiddenObjects: LandscapeObject[] = [];

    /**
     * World items spawned onto this tile within an instance.
     */
    public readonly worldItems: WorldItem[] = [];

    /**
     * Checks if this tile is devoid of any modifications.
     */
    public get empty(): boolean {
        return this.spawnedObjects.length === 0 && this.hiddenObjects.length === 0 && this.worldItems.length === 0;
    }
}

/**
 * A player or group instance within the world.
 */
export class WorldInstance {
    /**
     * A list of game world chunks that have modifications made to them in this instance.
     */
    public readonly chunkModifications = new Map<string, InstancedChunk>();

    /**
     * The tiles the instance's NPCs and players stand on (2004Scape's entity collision).
     */
    public readonly occupancy = new Occupancy();

    /**
     * A list of players currently in this instance.
     */
    public readonly players: Map<string, Player> = new Map<string, Player>();

    private _map: ComposedMap | null = null;
    /** Whether the map's walls stand: they go with everything else as the last one leaves. */
    private raised = false;

    /** The world's map cut out for those in here, who see nothing beyond it; none for all of it. */
    public cutOut: MapOfPieces | null = null;

    /**
     * Creates a new game world instance.
     * @param instanceId The instanceId to apply to this new world instance.
     */
    public constructor(public readonly instanceId: string) {}

    /** The map of its own this instance has, where it is not the world's. */
    public get map(): ComposedMap | null {
        return this._map;
    }

    /**
     * Gives the instance a map of its own, or another in place of the one it has. What content changed in the instance goes with the old map; items on the
     * ground stay where they lie. Everybody in it is sent the new one.
     */
    public composeMap(map: ComposedMap): void {
        const lying = [...this.chunkModifications.values()].flatMap(({ mods }) =>
            [...mods.values()].flatMap(({ worldItems }) => worldItems),
        );
        this.chunkModifications.clear();
        this._map = map;
        map.raise(this);
        this.raised = true;
        for (const item of lying) {
            const { chunk, mods } = this.getTileModifications(item.position);
            mods.worldItems.push(item);
            chunk.mods.set(item.position.key, mods);
        }
        for (const player of this.players.values()) {
            player.updateFlags.mapRegionUpdateRequired = true;
            player.refreshChunks();
        }
    }

    /**
     * Spawns a new world item in this instance.
     * @param item The item to spawn into the game world.
     * @param position The position to spawn the item at.
     * @param config Additional item spawn config.
     * If not provided, the item will stay within the instance indefinitely.
     */
    public spawnWorldItem(item: Item | number, position: Position, config?: ItemSpawnConfig): WorldItem {
        const { owner, respawns, expires } = config || {};

        if (typeof item === 'number') {
            item = { itemId: item, amount: 1 };
        }
        const worldItem: WorldItem = {
            itemId: item.itemId,
            amount: item.amount,
            ...(item.data ? { data: item.data } : {}),
            position,
            owner,
            droppedBy: owner,
            expires,
            respawns,
            instance: this,
        };

        const { chunk: instancedChunk, mods } = this.getTileModifications(position);

        if (owner && this.isSyncedWith(owner, position)) {
            // Shown to its owner at once, when their client holds the tile; otherwise it reaches them with the
            // chunk, as it comes into range. Everyone else is shown it after OWNED_ITEM_REVEAL_TICKS
            owner.outgoingPackets.setWorldItem(worldItem, worldItem.position);
        }

        mods.worldItems.push(worldItem);
        instancedChunk.mods.set(position.key, mods);

        // Revealed to everyone after OWNED_ITEM_REVEAL_TICKS, unless it cannot be traded: then, as 2004scape's revealObj
        // skips it, it stays its owner's alone until it expires, so nobody else can see it or pick it up
        if (owner && isTradeable(worldItem.itemId)) {
            schedule(standsFor(OWNED_ITEM_REVEAL_TICKS)).then(() => {
                if (worldItem.removed) {
                    return;
                }

                this.worldItemAdded(worldItem, owner);
                worldItem.owner = undefined;
            });
        } else if (!owner) {
            this.worldItemAdded(worldItem);
        }

        if (expires) {
            // If the world item is set to expire, set up a timeout to remove it from the game world after the
            // specified number of game cycles, the one it is put down in counted (a drop for 200 is gone 199 later: OSRS, 458
            // recorded).
            schedule(standsFor(expires)).then(() => {
                if (worldItem.removed) {
                    return;
                }

                this.despawnWorldItem(worldItem);
            });
        }

        return worldItem;
    }

    /**
     * De-spawns a world item from this instance.
     * @param worldItem The world item to de-spawn.
     */
    public despawnWorldItem(worldItem: WorldItem): void {
        if (worldItem.removed) {
            // Once only: one that comes back would else come back twice, for good
            return;
        }
        const chunkMap = this.getInstancedChunk(worldItem.position);

        const chunkMod = chunkMap.mods.get(worldItem.position.key);
        if (!chunkMod) {
            // Object no longer exists
            return;
        }

        if (chunkMod.worldItems && chunkMod.worldItems.length !== 0) {
            // This very item: two stacks of the same id and amount may lie on one tile with different data.
            const idx = chunkMod.worldItems.indexOf(worldItem);
            if (idx !== -1) {
                chunkMod.worldItems.splice(idx, 1);
            }
        }

        if (chunkMod.worldItems.length === 0) {
            this.clearTileIfEmpty(worldItem.position);
        }

        worldItem.removed = true;
        this.worldItemRemoved(worldItem);

        if (worldItem.respawns !== undefined) {
            this.respawnItem(worldItem);
        }
    }

    /**
     * Re-spawns a previously de-spawned world item after a specified amount of time.
     * @param worldItem The item to re-spawn.
     */
    public async respawnItem(worldItem: WorldItem): Promise<void> {
        if (worldItem.respawns === undefined) {
            logger.warn(`Attempting to respawn item ${worldItem.itemId} at ${worldItem.position.key} that does not have a respawn time.`);
            return;
        }

        await schedule(standsFor(worldItem.respawns));

        this.spawnWorldItem(
            {
                itemId: worldItem.itemId,
                amount: worldItem.amount,
                ...(worldItem.data ? { data: worldItem.data } : {}),
            },
            worldItem.position,
            {
                respawns: worldItem.respawns,
                owner: worldItem.owner,
                expires: worldItem.expires,
            },
        );
    }

    /**
     * Plays a graphic on a tile for the players of this instance who can see it.
     */
    public playGraphic(position: Position, id: number, height: number = 0, delay: number = 0): void {
        for (const player of activeWorld.findNearbyPlayers(position, 32, this.instanceId) || []) {
            player.outgoingPackets.sendStationaryGraphic(position, id, height, delay);
        }
    }

    /**
     * Adds a world item to the view of the players in this instance whose client draws its tile.
     * @param worldItem The world item that was added.
     * @param excludePlayer [optional] A specific player to not show this world item update to.
     * Usually this is used when a player drops the item and it should appear for them immediately, but have a delay
     * before being shown to other players in the instance.
     */
    public worldItemAdded(worldItem: WorldItem, excludePlayer?: Player): void {
        this.playersSyncedWith(worldItem.position).forEach(player => {
            if (excludePlayer && excludePlayer.isSamePerson(player)) {
                return;
            }

            player.outgoingPackets.setWorldItem(worldItem, worldItem.position);
        });
    }

    /**
     * Removes a world item from the view of the players in this instance whose client draws its tile: of its owner alone while it is
     * theirs alone, for the client is told only of an item's id, and another's of the same kind may lie on the tile.
     * @param worldItem The world item that was removed.
     */
    public worldItemRemoved(worldItem: WorldItem): void {
        this.playersSyncedWith(worldItem.position)
            .filter(player => !worldItem.owner || worldItem.owner.isSamePerson(player))
            .forEach(player => player.outgoingPackets.removeWorldItem(worldItem, worldItem.position));
    }

    /**
     * Temporarily hides a game object from the game world.
     * @param object The game object to temporarily hide from view.
     * @param hideTicks The number of game cycles/ticks before the object will be shown again.
     */
    public async hideGameObjectTemporarily(object: LandscapeObject, hideTicks: number): Promise<void> {
        this.hideGameObject(object);
        await schedule(hideTicks);
        this.showGameObject(object);
    }

    /**
     * Spawns a temporary game object within the game world.
     * @param object The game object to spawn.
     * @param position The position to spawn the object at.
     * @param despawnTicks The number of game cycles/ticks before the object will de-spawn.
     */
    public async spawnTemporaryGameObject(object: LandscapeObject, position: Position, despawnTicks: number): Promise<void> {
        this.spawnGameObject(object);
        await schedule(despawnTicks);
        this.despawnGameObject(object);
    }

    /**
     * Removes one game object and adds another to the game world. The new object may be completely different from
     * the one being removed, and in different positions. NOT to be confused with `replaceObject`, which will replace
     * and existing object with another object of the same type, orientation, and position.
     * @param newObject The game object being spawned.
     * @param oldObject The game object being removed.
     * @param newObjectInCache Whether or not the object being added is the original game-cache object.
     */
    public toggleGameObjects(newObject: LandscapeObject, oldObject: LandscapeObject, newObjectInCache: boolean): void {
        if (newObjectInCache) {
            this.showGameObject(newObject);
            this.despawnGameObject(oldObject);
        } else {
            this.hideGameObject(oldObject);
            this.spawnGameObject(newObject);
        }
    }

    /**
     * Replaces a game object within the instance with a different object of the same object type, orientation, and position.
     * NOT to be confused with `toggleGameObjects`, which removes one object and adds a different one that may have a differing
     * type, orientation, or position (such as a door being opened).
     * @param replacement The new game object to spawn, or the id of the location object to spawn. When it is the map's own, which
     * something stands in for, that is taken away and the map's shown again.
     * @param oldObject The game object being replaced. Usually a game-cache-stored object.
     * @param respawnTicks [optional] How many ticks it will take before the original location object respawns.
     * If not provided, the original game object will never re-spawn and the new location object will forever
     * remain in it's place (in this instance). One undone by hand meanwhile stays as it was left.
     */
    public async replaceGameObject(
        replacement: LandscapeObject | number,
        oldObject: LandscapeObject,
        respawnTicks?: number,
    ): Promise<void> {
        let newObject: LandscapeObject;
        if (typeof replacement === 'number') {
            newObject = {
                objectId: replacement,
                x: oldObject.x,
                y: oldObject.y,
                level: oldObject.level,
                type: oldObject.type,
                orientation: oldObject.orientation,
            };
        } else {
            newObject = replacement;
        }

        const { mods } = this.getTileModifications(new Position(newObject.x, newObject.y, newObject.level));
        const isNew = ({ objectId, type, orientation }: LandscapeObject): boolean =>
            objectId === newObject.objectId && type === newObject.type && orientation === newObject.orientation;
        if (mods.spawnedObjects.some(isNew)) {
            // Two players emptied the same rock on the same tick: the first replacement stands, and its timer
            return;
        }
        if (mods.hiddenObjects.some(isNew)) {
            // Put back by hand (a coffin shut again): the map's own once more, with nothing left to time
            this.despawnGameObject(oldObject);
            this.showGameObject(newObject);
            return;
        }

        this.hideGameObject(oldObject);
        this.spawnGameObject(newObject);

        if (respawnTicks !== undefined) {
            await schedule(respawnTicks);
            // Only this replacement: a chest shut by hand and opened again has another, with a timer of its own
            const { mods: now } = this.getTileModifications(new Position(newObject.x, newObject.y, newObject.level));
            if (!now.spawnedObjects.includes(newObject)) {
                return;
            }
            this.despawnGameObject(newObject);
            this.showGameObject(oldObject);
        }
    }

    /**
     * Spawn a new game object into the instance.
     * @param object The game object to spawn.
     * @param reference Whether or not the object being spawned is a reference to an existing object or if it should
     * be sent to the game client for forced rendering. Defaults to false for forced rendering.
     */
    public spawnGameObject(object: LandscapeObject, reference: boolean = false): void {
        const position = new Position(object.x, object.y, object.level);

        const { chunk: instancedChunk, mods } = this.getTileModifications(position);

        // The same object spawned twice is a no-op; a different object of the same type on the same tile is a
        // replacement (a stump over a felled tree, a door swung open) and must go through.
        if (
            mods.spawnedObjects.find(
                o =>
                    o.objectId === object.objectId &&
                    o.x === object.x &&
                    o.y === object.y &&
                    o.level === object.level &&
                    o.type === object.type,
            )
        ) {
            return;
        }

        mods.spawnedObjects.push(object);
        instancedChunk.mods.set(position.key, mods);

        instancedChunk.collisionMap.markGameObject(object, true);

        this.playersSyncedWith(position).forEach(player => player.outgoingPackets.setLocationObject(object, position));
    }

    /**
     * Remove a previously spawned game object from the instance.
     * @param object The game object to de-spawn.
     */
    public despawnGameObject(object: LandscapeObject): void {
        const position = new Position(object.x, object.y, object.level);
        const instancedChunk = this.getInstancedChunk(position);

        const tileModifications = instancedChunk.mods.get(position.key);
        if (!tileModifications) {
            // Object no longer exists
            return;
        }

        if (tileModifications.spawnedObjects && tileModifications.spawnedObjects.length !== 0) {
            const idx = tileModifications.spawnedObjects.findIndex(
                o => o.objectId === object.objectId && o.type === object.type && o.orientation === object.orientation,
            );
            if (idx !== -1) {
                tileModifications.spawnedObjects.splice(idx, 1);
            }
        }

        if (tileModifications.spawnedObjects.length === 0) {
            this.clearTileIfEmpty(position);
        }

        instancedChunk.collisionMap.markGameObject(object, false);

        this.playersSyncedWith(position).forEach(player => player.outgoingPackets.removeLocationObject(object, position));
    }

    /**
     * Plays an animation on an object for everyone in the instance who can see its tile. Nothing is stored: a player
     * who comes into range later sees the object still.
     */
    public animateGameObject(object: LandscapeObject, animationId: number): void {
        const position = new Position(object.x, object.y, object.level);
        this.playersSyncedWith(position).forEach(player => player.outgoingPackets.animateLocationObject(object, position, animationId));
    }

    /**
     * Hides a static game object from an instance.
     * @param object The cache game object to hide from the instance.
     */
    public hideGameObject(object: LandscapeObject): void {
        const position = new Position(object.x, object.y, object.level);

        const { chunk: instancedChunk, mods } = this.getTileModifications(position);

        mods.hiddenObjects.push(object);
        instancedChunk.mods.set(position.key, mods);

        instancedChunk.collisionMap.markGameObject(object, false);

        this.playersSyncedWith(position).forEach(player => player.outgoingPackets.removeLocationObject(object, position));
    }

    /**
     * Shows a previously hidden static game object.
     * @param object The cache game object to stop hiding from view.
     */
    public showGameObject(object: LandscapeObject): void {
        const position = new Position(object.x, object.y, object.level);
        const instancedChunk = this.getInstancedChunk(position);

        const tileModifications = instancedChunk.mods.get(position.key);

        if (!tileModifications) {
            // Object no longer exists
            return;
        }

        if (tileModifications.hiddenObjects && tileModifications.hiddenObjects.length !== 0) {
            const idx = tileModifications.hiddenObjects.findIndex(
                o => o.objectId === object.objectId && o.type === object.type && o.orientation === object.orientation,
            );
            if (idx !== -1) {
                tileModifications.hiddenObjects.splice(idx, 1);
            }
        }

        if (tileModifications.hiddenObjects.length === 0) {
            this.clearTileIfEmpty(position);
        }

        instancedChunk.collisionMap.markGameObject(object, true);

        this.playersSyncedWith(position).forEach(player => player.outgoingPackets.setLocationObject(object, position));
    }

    /**
     * The players of this instance whose client holds the tile's chunk: the chunks around a player's own, which
     * the server sends in full as they come into range. A change to an object or a ground item goes to all of
     * them, or a client that is shown the chunk keeps an open door shut, and plans its walks around a door the
     * server has opened, or keeps showing an item someone has picked up.
     */
    private playersSyncedWith(position: Position): Player[] {
        // The farthest a player can stand from a tile in a chunk they hold: so many chunks and the rest of their own
        const reach = (SURROUNDING_CHUNK_RADIUS + 1) * 8;
        return (activeWorld.findNearbyPlayers(position, reach * 2, this.instanceId) || []).filter(player =>
            this.isSyncedWith(player, position),
        );
    }

    /**
     * Whether the player's client holds the tile's chunk, and so can be told of a change there: a packet for any
     * other tile cannot be placed, its offsets out of range.
     */
    private isSyncedWith(player: Player, position: Position): boolean {
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(position);
        return player.nearbyChunks.some(nearby => nearby.equals(chunk));
    }

    /**
     * Fetch a list of world modifications from this instance.
     * @param worldPosition The game world position to find the chunk for.
     */
    public getInstancedChunk(worldPosition: Position): InstancedChunk;

    /**
     * Fetch a list of world modifications from this instance.
     * @param x The X coordinate to find the chunk of.
     * @param y The Y coordinate to find the chunk of.
     * @param level The height level of the chunk.
     */
    public getInstancedChunk(x: number, y: number, level: number): InstancedChunk;

    public getInstancedChunk(worldPositionOrX: Position | number, y?: number, level?: number): InstancedChunk {
        let chunkPosition: Position | null = null;

        if (typeof worldPositionOrX === 'number') {
            const chunk = activeWorld.chunkManager.getChunk({
                x: worldPositionOrX,

                // using ! here because we know that if the first parameter is a number, the other two will be too
                y: y!,
                level: level!,
            });

            if (chunk) {
                chunkPosition = chunk.position;
            }
        } else {
            chunkPosition = activeWorld.chunkManager.getChunkForWorldPosition(worldPositionOrX)?.position || null;
        }

        if (!chunkPosition) {
            // Chunk not found - fail gracefully
            logger.error('Failed to find chunk for world position', worldPositionOrX, y, level);
            logger.error('Something has likely gone horribly wrong!');

            return {
                collisionMap: new CollisionMap(0, 0, 0, { instance: this }),
                mods: new Map<string, TileModifications>(),
            };
        }

        if (!this.chunkModifications.has(chunkPosition.key)) {
            this.chunkModifications.set(chunkPosition.key, {
                collisionMap: new CollisionMap(chunkPosition.x, chunkPosition.y, chunkPosition.level, { instance: this }),
                mods: new Map<string, TileModifications>(),
            });
        }

        // using ! here because we know the chunk exists, as we've just created it if it didn't
        return this.chunkModifications.get(chunkPosition.key)!;
    }

    /**
     * Fetches the list of tile modifications for a specific game tile in this instance.
     * @param worldPosition The world position to find the modifications for.
     */
    public getTileModifications(worldPosition: Position): { chunk: InstancedChunk; mods: TileModifications } {
        const instancedChunk = this.getInstancedChunk(worldPosition);
        if (instancedChunk.mods.has(worldPosition.key)) {
            return {
                chunk: instancedChunk,
                // using ! here because we know it exists
                mods: instancedChunk.mods.get(worldPosition.key)!,
            };
        }

        return { chunk: instancedChunk, mods: new TileModifications() };
    }

    /**
     * Adds a new player to this instance.
     * @param player The player to allow in.
     */
    public addPlayer(player: Player): void {
        this.players.set(player.username, player);
        // The last one out took the walls along (removePlayer)
        if (this._map && !this.raised) {
            this._map.raise(this);
            this.raised = true;
        }
    }

    /**
     * Removes a player from this instance.
     * If the instance is not the global instance and
     * there are no more players within it, then this will gracefully close the instance.
     * @param player The player remove from the instance.
     */
    public removePlayer(player: Player): void {
        this.players.delete(player.username);

        if (this.instanceId !== activeWorld.globalInstance.instanceId && this.players.size === 0) {
            this.chunkModifications.clear();
            this.raised = false;
            const instancedNpcs = activeWorld.findNpcsByInstance(this.instanceId);
            instancedNpcs?.forEach(npc => npc.despawn());
        }
    }

    /**
     * Checks to see if the specified world tile is devoid of modifications for this instance.
     * If it is, this method will delete the `TileModifications` entry to free up memory.
     * @param worldPosition The position of the game world tile to check.
     * @private
     */
    private clearTileIfEmpty(worldPosition: Position): void {
        const instancedChunk = this.getInstancedChunk(worldPosition);

        const mods = instancedChunk.mods.get(worldPosition.key);

        if (!mods) {
            return;
        }

        if (mods.empty) {
            instancedChunk.mods.delete(worldPosition.key);
        }
    }
}
