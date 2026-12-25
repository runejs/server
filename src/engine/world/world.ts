import Quadtree from 'quadtree-lib';
import { Subject, lastValueFrom } from 'rxjs';
import { take } from 'rxjs/operators';
import { v4 } from 'uuid';

import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';

import { loadActionFiles } from '@engine/action/loader';
import type { CacheRef } from '@engine/config/cache-refs';
import { findItem, findNpc, findObject, itemSpawns, modScenery, npcSpawns, soundId } from '@engine/config/config-handler';
import { NpcSpawn } from '@engine/config/npc-spawn-config';
import { loadPlugins } from '@engine/plugins/loader';
import { Social } from '@engine/social/social';
import type { Task } from '@engine/task/task';
import { TaskScheduler } from '@engine/task/task-scheduler';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { playerExists } from '@engine/world/actor/player/player-data';
import { turnClock } from '@engine/world/actor/tick-queue';
import { ExamineCache } from '@engine/world/config/examine-data';
import { parseScenerySpawns } from '@engine/world/config/scenery-spawns';
import { TravelLocations } from '@engine/world/config/travel-locations';
import type { Direction } from '@engine/world/direction';
import { WorldInstance } from '@engine/world/instances';
import { ChunkManager } from '@engine/world/map/chunk-manager';
import { type ConstructedRegion, onCustomMap } from '@engine/world/map/region';
import { getTemplateLocalX, getTemplateLocalY } from '@engine/world/map/region';
import { Position } from '@engine/world/position';
import { slowTicks } from '@engine/world/slow-ticks';
import { schedule } from '@engine/world/task';
import { IntervalTickDriver, type TickDriver } from '@engine/world/tick-driver';
import { isPlayer } from './actor/util';
import { TickErrors } from './tick-errors';

export interface QuadtreeKey {
    x: number;
    y: number;
    actor: Actor;
}

/**
 * Controls the game world and all entities within it.
 */
/**
 * How long a killed NPC stays gone when its config does not say: fifteen seconds, the common low-level respawn.
 */
const DEFAULT_NPC_RESPAWN_TICKS = 25;

/**
 * Resolves once every promise continuation queued so far has run: a macrotask turn, after which the microtask
 * queue has drained however deep the chains were.
 */
const settled = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

/** A tick that went on to its end though something in it failed, and was written down there. */
class TickFailed extends Error {
    public constructor(cause: unknown) {
        super(cause instanceof Error ? cause.message : String(cause), { cause });
        this.name = 'TickFailed';
        if (cause instanceof Error) {
            this.stack = cause.stack;
        }
    }
}

const nameInLog = (actor: Player | Npc): string => {
    const { x, y, level } = actor.position;
    return `${isPlayer(actor) ? `player ${actor.username}` : `NPC ${(actor as Npc).key}`} at ${x},${y},${level}`;
};

/** How near a player an NPC must be, in tiles at least, to take its turn when it has nothing to do but wander. */
export const WATCH_DISTANCE = 32;
const BLOCK_SHIFT = 5; // blocks of 32 tiles

const blockOf = (position: { x: number; y: number }): number => ((position.x >> BLOCK_SHIFT) << 16) | (position.y >> BLOCK_SHIFT);

/** The blocks within WATCH_DISTANCE of any player, on any level: an NPC in one of them takes its turn. */
const watchedBlocks = (players: { position: { x: number; y: number } }[]): Set<number> => {
    const blocks = new Set<number>();
    for (const { position } of players) {
        for (let x = (position.x - WATCH_DISTANCE) >> BLOCK_SHIFT; x <= (position.x + WATCH_DISTANCE) >> BLOCK_SHIFT; x++) {
            for (let y = (position.y - WATCH_DISTANCE) >> BLOCK_SHIFT; y <= (position.y + WATCH_DISTANCE) >> BLOCK_SHIFT; y++) {
                blocks.add((x << 16) | y);
            }
        }
    }
    return blocks;
};

/**
 * The next free slot of a list after the one taken last, round and round, or -1 when it is full. A slot just freed is
 * so the last to be taken again: a click on its way to who had it does not reach who has it next.
 */
const nextFreeSlot = (list: readonly unknown[], last: number): number => {
    for (let step = 1; step <= list.length; step++) {
        const slot = (last + step) % list.length;
        if (!list[slot]) {
            return slot;
        }
    }
    return -1;
};

export class World {
    public static readonly MAX_PLAYERS = 1600;
    public static readonly MAX_NPCS = 30000;
    public static readonly TICK_LENGTH = 600;

    public readonly playerList: Player[] = new Array(World.MAX_PLAYERS).fill(null);
    public readonly npcList: Npc[] = new Array(World.MAX_NPCS).fill(null);
    private lastPlayerSlot = -1;
    private lastNpcSlot = -1;
    /** Those who joined the world since the tick's turns began, raised in the turn of a player or an NPC. */
    private raisedThisTick: Npc[] = [];
    public readonly chunkManager: ChunkManager = new ChunkManager();
    public readonly examine: ExamineCache = new ExamineCache();
    public readonly scenerySpawns: LandscapeObject[];
    public readonly social = new Social(playerExists);
    public readonly travelLocations: TravelLocations = new TravelLocations();
    public readonly playerTree: Quadtree<QuadtreeKey>;
    public readonly npcTree: Quadtree<QuadtreeKey>;
    public readonly globalInstance = new WorldInstance(v4());
    public readonly tickComplete: Subject<void> = new Subject<void>();
    private readonly scheduler = new TaskScheduler();
    private readonly tickDriver: TickDriver;
    private readonly tickErrors = new TickErrors();

    /**
     * How many ticks this world has completed. This is the game's clock: every tick-scheduled event is
     * expressed against it, and a test harness reads it to know exactly where the world stands.
     */
    private _currentTick: number = 0;

    private readonly debugCycleDuration: boolean = process.argv.indexOf('-tickTime') !== -1;

    /**
     * @param tickDriver Decides when ticks happen. Defaults to a real-time driver on `TICK_LENGTH`; a harness
     *                   passes a `ManualTickDriver` and advances the world by hand.
     */
    public constructor(tickDriver?: TickDriver) {
        this.tickDriver =
            tickDriver ??
            new IntervalTickDriver(
                World.TICK_LENGTH,
                this.debugCycleDuration
                    ? (duration, delay) => logger.info(`World tick completed in ${duration} ms, next tick in ${delay} ms.`)
                    : undefined,
                // An actor's error is written down where it happened; anything else is the world's own
                error => error instanceof TickFailed || this.tickErrors.report('the world', error, this._currentTick),
            );
        this.scenerySpawns = [...parseScenerySpawns(), ...modScenery];
        this.playerTree = new Quadtree<QuadtreeKey>({
            width: 10000,
            height: 10000,
        });
        this.npcTree = new Quadtree<QuadtreeKey>({
            width: 10000,
            height: 10000,
        });
    }

    public async startup(): Promise<void> {
        await loadPlugins();
        await loadActionFiles();
        this.spawnGlobalNpcs();
        this.spawnWorldItems();
        this.spawnScenery();
        this.tickDriver.start(() => this.worldTick());
    }

    public shutdown(): void {
        this.tickDriver.stop();
        this.kickAllPlayers();
        logger.info(`Shutting down world...`);
    }

    /**
     * Adds a task to the world scheduler queue. These tasks will run forever until they are cancelled.
     *
     * @warning Did you mean to add a world task, rather than an Actor task?
     *
     * If the task has a stack type of `NEVER`, other tasks in the same group will be cancelled.
     *
     * @param task The task to add
     */
    public enqueueTask(task: Task): void {
        this.scheduler.enqueue(task);
    }

    /**
     * Searched for an object by ID at the given position in any of the player's active instances.
     * @param actor The actor to find the object for.
     * @param objectId The game ID of the object.
     * @param objectPosition The game world position that the object is expected at.
     */
    public findObjectAtLocation(
        actor: Actor,
        objectId: number,
        objectPosition: Position,
    ): { object: LandscapeObject | null; cacheOriginal: boolean } {
        const x = objectPosition.x;
        const y = objectPosition.y;

        const objectChunk = this.chunkManager.getChunkForWorldPosition(objectPosition);

        let customMap = false;
        if (isPlayer(actor) && actor.metadata.customMap && onCustomMap(objectPosition)) {
            customMap = true;
            const templateMapObject = this.findCustomMapObject(actor, objectId, objectPosition);
            if (templateMapObject) {
                return { object: templateMapObject, cacheOriginal: true };
            }
        }

        let cacheOriginal = true;

        let tileModifications;
        let personalTileModifications;

        if (isPlayer(actor)) {
            const instance = actor.instance;

            if (!instance) {
                throw new Error(`Player ${actor.username} has no instance.`);
            }

            tileModifications = instance.getTileModifications(objectPosition);
            personalTileModifications = actor.personalInstance.getTileModifications(objectPosition);
        } else {
            tileModifications = this.globalInstance.getTileModifications(objectPosition);
        }

        let landscapeObject = customMap ? null : objectChunk.getFilestoreLandscapeObject(objectId, objectPosition);
        if (!landscapeObject) {
            const tileObjects = [...tileModifications.mods.spawnedObjects];

            if (isPlayer(actor)) {
                tileObjects.push(...personalTileModifications.mods.spawnedObjects);
            }

            landscapeObject =
                tileObjects.find(spawnedObject => spawnedObject.objectId === objectId && spawnedObject.x === x && spawnedObject.y === y) ||
                null;

            cacheOriginal = false;

            if (!landscapeObject) {
                return { object: null, cacheOriginal: false };
            }
        }

        const hiddenTileObjects = [...tileModifications.mods.hiddenObjects];

        if (isPlayer(actor)) {
            hiddenTileObjects.push(...personalTileModifications.mods.hiddenObjects);
        }

        if (
            hiddenTileObjects.findIndex(
                spawnedObject => spawnedObject.objectId === objectId && spawnedObject.x === x && spawnedObject.y === y,
            ) !== -1
        ) {
            return { object: null, cacheOriginal: false };
        }

        return {
            object: landscapeObject,
            cacheOriginal,
        };
    }

    /**
     * Locates a map template object from the actor's active custom map (if applicable).
     * @param actor The actor to find the object for.
     * @param objectId The ID of the object to find.
     * @param objectPosition The position of the copied object to find the template of.
     */
    public findCustomMapObject(actor: Actor, objectId: number, objectPosition: Position): LandscapeObject | null {
        const map = (actor?.metadata?.customMap as ConstructedRegion) || null;

        if (!map) {
            return null;
        }

        const objectConfig = findObject(objectId);

        if (!objectConfig) {
            return null;
        }

        const objectChunk = this.chunkManager.getChunkForWorldPosition(objectPosition);
        const mapChunk = activeWorld.chunkManager.getChunkForWorldPosition(map.renderPosition);

        const chunkIndexX = objectChunk.position.x - (mapChunk.position.x - 2);
        const chunkIndexY = objectChunk.position.y - (mapChunk.position.y - 2);

        const objectTile = map.chunks[actor.position.level][chunkIndexX][chunkIndexY];

        const tileX = objectTile.templatePosition.x;
        const tileY = objectTile.templatePosition.y;
        const tileOrientation = objectTile.orientation;

        const objectLocalX = objectPosition.x - (objectChunk.position.x + 6) * 8;
        const objectLocalY = objectPosition.y - (objectChunk.position.y + 6) * 8;

        const mapTemplateWorldX = tileX;
        const mapTemplateWorldY = tileY;
        const mapTemplateChunk = activeWorld.chunkManager.getChunkForWorldPosition(
            new Position(mapTemplateWorldX, mapTemplateWorldY, objectPosition.level),
        );

        const templateLocalX = getTemplateLocalX(
            tileOrientation,
            objectLocalX,
            objectLocalY,
            objectConfig?.rendering?.sizeX || 1,
            objectConfig?.rendering?.sizeY || 1,
        );
        const templateLocalY = getTemplateLocalY(
            tileOrientation,
            objectLocalX,
            objectLocalY,
            objectConfig?.rendering?.sizeX || 1,
            objectConfig?.rendering?.sizeY || 1,
        );

        const templateObjectPosition = new Position(
            mapTemplateWorldX + templateLocalX,
            mapTemplateWorldY + templateLocalY,
            objectPosition.level,
        );
        const realObject = mapTemplateChunk.getFilestoreLandscapeObject(objectId, templateObjectPosition);

        if (!realObject) {
            return null;
        }

        realObject.x = objectPosition.x;
        realObject.y = objectPosition.y;
        realObject.level = objectPosition.level;

        let rotation = realObject.orientation + objectTile.orientation;
        if (rotation > 3) {
            rotation -= 4;
        }

        realObject.orientation = rotation;

        return realObject || null;
    }

    /**
     * Saves player data for every active player within the game world before logging
     * them out for a gentle game server shutdown.
     */
    public kickAllPlayers(): void {
        if (!this.playerList) {
            return;
        }

        logger.info(`Kicking all players...`);

        this.playerList.filter(player => player !== null).forEach(player => player.logout());

        logger.info(`Player data save complete, world is now empty.`);
    }

    /**
     * Saves player data for every active player within the game world.
     */
    public saveOnlinePlayers(): void {
        if (!this.playerList) {
            return;
        }

        logger.info(`Saving player data...`);

        for (const player of this.playerList.filter(each => each !== null)) {
            try {
                player.save();
            } catch (error) {
                // One save that fails must not cost the players after it theirs
                logger.error(`${player.username} could not be saved: ${error instanceof Error ? error.stack : error}`);
            }
        }

        logger.info(`Player data saved.`);
    }

    /**
     * Players a sound at a specific position for all players within range of that position.
     * @param position The position to play the sound at.
     * @param sound The sound effect: the 435's by number, a mod's by key.
     * @param plays How many times it plays back to back (the client has no volume for it): once by default.
     * @param distance The distance which the sound should reach, in tiles each way.
     * @param radius How far from the tile the client hears it, falling off to nothing (the packet's radius): 5 unless given.
     * @param delay The client cycles before it plays.
     */
    public playLocationSound(
        position: Position,
        instanceId: string,
        sound: CacheRef,
        plays: number = 1,
        distance: number = 10,
        radius: number = 5,
        delay: number = 0,
    ): void {
        const id = soundId(sound);
        // findNearbyPlayers takes a square's side: this many tiles each way is twice it and one
        this.findNearbyPlayers(position, distance * 2 + 1, instanceId).forEach(player => {
            player.outgoingPackets.playSoundAtPosition(id, position.x, position.y, plays, radius, delay);
        });
    }

    /**
     * Finds all NPCs within the given distance from the given position that have the specified Npc ID.
     * @param position The center position to search from.
     * @param npcId The ID of the NPCs to find.
     * @param distance The maximum distance to search for NPCs.
     * @param instanceId The NPC's active instance.
     */
    public findNearbyNpcsById(
        position: Position,
        npcId: number,
        distance: number,
        instanceId: string = activeWorld.globalInstance.instanceId,
    ): Npc[] {
        return this.npcTree
            .colliding({
                x: position.x - distance / 2,
                y: position.y - distance / 2,
                width: distance,
                height: distance,
            })
            .map(quadree => quadree.actor as Npc)
            .filter(npc => npc.id === npcId && npc.instanceId === instanceId);
    }

    /**
     * Finds all NPCs within the game world that have the specified Npc Key.
     * @param npcKey The Key of the NPCs to find.
     * @param instanceId The NPC's active instance.
     */
    public findNpcsByKey(npcKey: string, instanceId: string = activeWorld.globalInstance.instanceId): Npc[] {
        return this.npcList.filter(npc => npc && npc.key === npcKey && npc.instanceId === instanceId);
    }

    /**
     * Finds all NPCs within the game world that have the specified Npc ID.
     * @param npcId The ID of the NPCs to find.
     * @param instanceId The NPC's active instance.
     */
    public findNpcsById(npcId: number, instanceId: string = activeWorld.globalInstance.instanceId): Npc[] {
        return this.npcList.filter(npc => npc && npc.id === npcId && npc.instanceId === instanceId);
    }

    /**
     * Finds all NPCs within the specified instance.
     * @param instanceId The NPC's active instance.
     */
    public findNpcsByInstance(instanceId: string): Npc[] {
        return this.npcList.filter(npc => npc && npc.instanceId === instanceId);
    }

    /**
     * Finds all NPCs within the given distance from the given position.
     * @param position The center position to search from.
     * @param distance The maximum distance to search for NPCs.
     * @param instanceId The NPC's active instance.
     */
    public findNearbyNpcs(position: Position, distance: number, instanceId: string = activeWorld.globalInstance.instanceId): Npc[] {
        return this.npcTree
            .colliding({
                x: position.x - distance / 2,
                y: position.y - distance / 2,
                width: distance,
                height: distance,
            })
            .map(quadree => quadree.actor as Npc)
            .filter(npc => npc.instanceId === instanceId);
    }

    /**
     * Finds the NPCs within the given distance of a player that the player can see: those of the player's instance
     * and those spawned into the player's personal instance.
     */
    public findNpcsVisibleTo(player: Player, distance: number): Npc[] {
        return this.npcTree
            .colliding({
                x: player.position.x - distance / 2,
                y: player.position.y - distance / 2,
                width: distance,
                height: distance,
            })
            .map(quadree => quadree.actor as Npc)
            .filter(npc => npc.visibleTo(player));
    }

    /**
     * Finds all Players in a square centred on the given position.
     * @param position The center position to search from.
     * @param distance The square's side, in tiles: twice the farthest distance searched, plus one.
     * @param instanceId The player's active instance.
     */
    public findNearbyPlayers(position: Position, distance: number, instanceId: string): Player[] {
        return this.playerTree
            .colliding({
                x: position.x - distance / 2,
                y: position.y - distance / 2,
                width: distance,
                height: distance,
            })
            .map(quadree => quadree.actor as Player)
            .filter(player => player.personalInstance.instanceId === instanceId || player.instance?.instanceId === instanceId);
    }

    /**
     * Finds a logged in player via their username.
     * @param username The player's username.
     */
    public findActivePlayerByUsername(username: string): Player | null {
        username = username.toLowerCase();
        return this.playerList.find(p => p && p.username.toLowerCase() === username) || null;
    }

    /**
     * Spawns the list of pre-configured items into either the global instance or a player's personal instance.
     * @param player [optional] The player to load the instanced items for. Uses the global world instance if not provided.
     */
    public spawnWorldItems(player?: Player): void {
        const instance = player ? player.personalInstance : this.globalInstance;

        itemSpawns
            .filter(spawn => (player ? spawn.instance === 'player' : spawn.instance === 'global'))
            .forEach(itemSpawn => {
                const itemDetails = findItem(itemSpawn.itemKey);
                if (itemDetails && itemDetails.gameId !== undefined) {
                    instance.spawnWorldItem({ itemId: itemDetails.gameId, amount: itemSpawn.amount }, itemSpawn.spawnPosition, {
                        respawns: itemSpawn.respawn,
                        owner: player || undefined,
                    });
                } else {
                    logger.error(`Item ${itemSpawn.itemKey} can not be spawned; it has not yet been registered on the server.`);
                }
            });
    }

    public spawnGlobalNpcs(): void {
        npcSpawns.forEach(npcSpawn => {
            const npcDetails = findNpc(npcSpawn.npcKey);
            this.registerNpc(new Npc(npcDetails, npcSpawn));
        });
    }

    /**
     * Spawns an NPC by config key or cache id.
     *
     * An NPC without a config is keyed `unknown_<id>`: it appears and can be clicked, but no hook can name it, so a
     * quest's cast needs configs. The instance is the global world unless given, as an instance or its id; an NPC is
     * seen only by players whose instance it shares. With `respawn: false` it never comes back after dying, and
     * `npc.despawn()` removes it.
     */
    public async spawnNpc(
        npcKey: string | number,
        position: Position,
        face: Direction,
        movementRadius: number = 0,
        instance: WorldInstance | string | null = null,
        options: { respawn?: boolean } = {},
    ): Promise<Npc> {
        if (!npcKey) {
            throw new Error('NPC key must be provided.');
        }

        const npcData = findNpc(npcKey);
        const key = npcData.key ?? `unknown_${npcData.gameId}`;
        const spawn = new NpcSpawn(key, position, movementRadius, face, options.respawn ?? true);
        // Placed by a script, not by the game's map: it stays where it is put
        spawn.scripted = true;
        const npc = new Npc(npcData, spawn, this.resolveInstance(instance));

        await this.registerNpc(npc);

        return npc;
    }

    /**
     * The world instance with this id: the global one, or the shared or personal instance of a player online.
     */
    public resolveInstance(instance: WorldInstance | string | null): WorldInstance {
        if (instance === null) {
            return this.globalInstance;
        }
        if (instance instanceof WorldInstance) {
            return instance;
        }
        if (instance === this.globalInstance.instanceId) {
            return this.globalInstance;
        }

        for (const player of this.playerList) {
            if (!player) {
                continue;
            }
            if (player.personalInstance.instanceId === instance) {
                return player.personalInstance;
            }
            if (player.instance.instanceId === instance) {
                return player.instance;
            }
        }

        throw new Error(`No world instance ${instance}.`);
    }

    public spawnScenery(): void {
        this.scenerySpawns.forEach(locationObject => this.globalInstance.spawnGameObject(locationObject));
    }

    public generateFakePlayers(): void {
        const x: number = 3222;
        const y: number = 3222;
        let xOffset: number = 0;
        let yOffset: number = 0;

        const spawnChunk = this.chunkManager.getChunkForWorldPosition(new Position(x, y, 0));

        for (let i = 0; i < 1000; i++) {
            // TODO (Jameskmonger) we should be able to create a player without a connection, and without passing nulls in
            const player = new Player(null as any, null as any, null as any, i, `test${i}`, 'abs', true);
            this.registerPlayer(player);
            player.interfaceState.closeAllSlots();

            xOffset++;

            if (xOffset > 20) {
                xOffset = 0;
                yOffset--;
            }

            player.position = new Position(x + xOffset, y + yOffset, 0);
            const newChunk = this.chunkManager.getChunkForWorldPosition(player.position);

            if (!spawnChunk.equals(newChunk)) {
                spawnChunk.removePlayer(player);
                newChunk.addPlayer(player);
            }

            player.initiateRandomMovement();
        }
    }

    /**
     * Runs exactly one world tick: world tasks first, then every actor's tick, update and reset phases.
     *
     * The actor phases are skipped while nobody is online, but the clock still advances and `tickComplete`
     * still fires, so tick-scheduled events keep their timing regardless of who is watching.
     *
     * The tick driver decides when the next one starts.
     */
    public async worldTick(): Promise<void> {
        const activePlayers: Player[] = this.playerList.filter(player => player !== null);

        // What goes wrong for one player or NPC is theirs alone: the others still take their turns and get their
        // updates. The first error is thrown once the tick is done, so a test that steps the world hears of it.
        const errors: unknown[] = [];
        const failed = (who: string, error: unknown): void => {
            this.tickErrors.report(who, error, this._currentTick);
            errors.push(error);
        };
        const forEach = async <T extends Player | Npc>(actors: T[], work: (actor: T) => Promise<void>): Promise<void> => {
            await Promise.all(
                actors.map(async actor => {
                    try {
                        await work(actor);
                    } catch (error) {
                        failed(nameInLog(actor), error);
                    }
                }),
            );
        };

        slowTicks.start(this._currentTick);
        slowTicks.stage('scheduled work');
        try {
            this.scheduler.tick();
        } catch (error) {
            failed('scheduled work', error);
        }
        this.raisedThisTick = [];

        if (activePlayers.length !== 0) {
            // An NPC nobody is near, with nothing to do but wander, skips its turn: thousands of them across the map
            // would otherwise cost every tick. It takes its turns again once a player comes near.
            const watched = watchedBlocks(activePlayers);
            const activeNpcs: Npc[] = [];
            const pausedNpcs: Npc[] = [];
            for (const npc of this.npcList) {
                if (npc) {
                    // Paused and not woken since: still nothing to do. Only the others are asked again.
                    if (!watched.has(blockOf(npc.position)) && (npc.paused || npc.mayPause)) {
                        npc.paused = true;
                        pausedNpcs.push(npc);
                    } else {
                        npc.paused = false;
                        activeNpcs.push(npc);
                    }
                }
            }

            // The game's order, and the one that decides when a hit lands: every NPC takes its turn, then every
            // player. An NPC's hit on a player goes on the player's queue and lands in the same tick; a player's
            // hit on an NPC waits for the NPC's next turn, one tick later. Each pass settles before the next so a
            // continuation a turn started (a roll that awaited a pipe) has queued its effect where the next pass
            // will see it, and so the sync reads update flags that are complete for the tick
            // While the turns are played, a queue request on an actor whose turn is still to come counts from this
            // tick; one made between ticks (input) counts from the coming one (TickQueue.startTickForRequest)
            turnClock.tick = this._currentTick;
            turnClock.inProgress = true;
            try {
                slowTicks.stage(`turns of ${activeNpcs.length} NPCs`);
                await forEach(activeNpcs, npc => npc.tick());
                await settled();
                slowTicks.stage(`turns of ${activePlayers.length} players`);
                await forEach(activePlayers, player => player.tick());
                await settled();
            } finally {
                turnClock.inProgress = false;
            }

            slowTicks.stage('updates to clients');
            const raised = this.raisedThisTick;
            this.raisedThisTick = [];
            await forEach(activePlayers, player => player.update());
            // With the NPCs raised during the turns: they have been seen too, and would play their first animation twice
            await forEach([...activePlayers, ...activeNpcs, ...raised], actor => actor.reset());
            // A paused NPC something marked for an update anyway (a world event): cleared, so no one later sees it late
            await forEach(
                pausedNpcs.filter(npc => npc.updateFlags.updateBlockRequired || npc.metadata.teleporting),
                npc => npc.reset(),
            );
        }

        this._currentTick++;
        this.tickErrors.tickDone(this._currentTick);
        slowTicks.stage('after the turns');
        this.tickComplete.next();
        slowTicks.end(this._currentTick - 1);
        if (errors.length !== 0) {
            throw new TickFailed(errors[0]);
        }
    }

    public get currentTick(): number {
        return this._currentTick;
    }

    public async nextTick(): Promise<void> {
        await this.ticks(1);
    }

    /**
     * Resolves once `count` more ticks have completed. Resolves immediately for a count of zero or less.
     */
    public async ticks(count: number): Promise<void> {
        if (count <= 0) {
            return;
        }

        await lastValueFrom(this.tickComplete.asObservable().pipe(take(count)));
    }

    /** The NPCs waiting out their respawn time, for respawnNow. */
    private readonly pendingRespawns = new Set<Npc>();

    public async scheduleNpcRespawn(npc: Npc): Promise<boolean> {
        this.pendingRespawns.add(npc);
        await schedule(findNpc(npc.id)?.respawnTime ?? DEFAULT_NPC_RESPAWN_TICKS);
        // Brought back early by respawnNow: not a second time
        if (!this.pendingRespawns.delete(npc)) {
            return false;
        }
        return await this.registerNpc(npc);
    }

    /**
     * Brings back now every NPC waiting out its respawn time that `which` picks, as its respawn would (a boss's
     * bodyguards, back with him); their own respawns then do nothing. Returns those brought back.
     */
    public async respawnNow(which: (npc: Npc) => boolean): Promise<Npc[]> {
        const due = [...this.pendingRespawns].filter(which);
        for (const npc of due) {
            this.pendingRespawns.delete(npc);
            await this.registerNpc(npc);
        }
        return due;
    }

    /**
     * Returns the number of remaining open player slots before this world reaches maximum capacity.
     */
    public playerSlotsRemaining(): number {
        return this.playerList.filter(player => !player).length;
    }

    public findPlayer(playerUsername: string): Player | null {
        playerUsername = playerUsername.toLowerCase();
        return this.playerList?.find(p => Boolean(p) && p.username.toLowerCase() === playerUsername) || null;
    }

    public playerOnline(player: Player | string): boolean {
        if (typeof player === 'string') {
            player = player.toLowerCase();
            return this.playerList.findIndex(p => Boolean(p) && p.username.toLowerCase() === player) !== -1;
        } else {
            const foundPlayer = this.playerList[player.worldIndex];
            if (!foundPlayer) {
                return false;
            }

            return foundPlayer.equals(player);
        }
    }

    /**
     * Registers a new player to the game world.
     * Returns false if the world is full, otherwise returns true when the player has been registered.
     * @param player The player to register.
     */
    public registerPlayer(player: Player): boolean {
        if (!player) {
            return false;
        }

        const index = nextFreeSlot(this.playerList, this.lastPlayerSlot);

        if (index === -1) {
            logger.warn('World full!');
            return false;
        }

        this.lastPlayerSlot = index;
        player.worldIndex = index;
        this.playerList[index] = player;
        player.enterMap(this.playerTree);
        return true;
    }

    /**
     * Clears the given player's game world slot, signalling that they have disconnected fully.
     * @param player The player to remove from the world list.
     */
    public deregisterPlayer(player: Player): void {
        // Only their own slot: someone else may have it by now
        if (this.playerList[player.worldIndex] === player) {
            this.playerList[player.worldIndex] = null!;
        }
        player.leaveMap();
    }

    public npcExists(npc: Npc): boolean {
        const foundNpc = this.npcList[npc.worldIndex];
        if (!foundNpc || !foundNpc.exists) {
            return false;
        }

        return foundNpc.equals(npc);
    }

    public async registerNpc(npc: Npc): Promise<boolean> {
        if (!npc) {
            return false;
        }

        const index = nextFreeSlot(this.npcList, this.lastNpcSlot);

        if (index === -1) {
            logger.warn('NPC list full!');
            return false;
        }

        this.lastNpcSlot = index;
        npc.worldIndex = index;
        this.npcList[index] = npc;
        this.raisedThisTick.push(npc);
        npc.enterMap(this.npcTree);
        await npc.init();
        return true;
    }

    public deregisterNpc(npc: Npc): void {
        npc.exists = false;
        // Or nearby searches keep finding it: fifty such leftovers around a player hid every living NPC from them
        npc.leaveMap();
        if (this.npcList[npc.worldIndex] === npc) {
            this.npcList[npc.worldIndex] = null!;
        }
    }
}
