import { regionChangeActionFactory } from '@engine/action/pipe/region-change.action';
import { activeWorld } from '@engine/world';
import { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Chunk } from '@engine/world/map/chunk';
import { Subject } from 'rxjs';
import { Position } from '../position';
import type { Actor } from './actor';

/**
 * Controls an actor's movement.
 */
export class WalkingQueue {
    public readonly movementEvent = new Subject<Position>();
    public readonly movementEvent$ = this.movementEvent.asObservable();

    private queue: Position[];
    private _valid: boolean;
    /**
     * Whether a step of the walk being planned was refused: the walk ends where it was, and nothing after it is
     * added until the queue is cleared for another.
     */
    private blocked = false;
    /**
     * A pace that a script sets, overriding the actor's own: a cutscene runs an NPC or walks a player who has run
     * switched on. Null leaves it to the actor (players run when their run setting is on, NPCs walk).
     */
    public speed: 'walk' | 'run' | null = null;

    public constructor(private readonly actor: Actor) {
        this.queue = [];
        this._valid = false;
    }

    public moving(): boolean {
        return this.queue.length !== 0;
    }

    public clear(): void {
        this.queue = [];
        this.blocked = false;
        this.scripted = false;
        this.forced = false;
    }

    /**
     * Whether the walk is a script's (a cutscene's): its steps are checked against the map alone, not against who
     * stands where, so that nobody standing in the way can jam it. Cleared with the walk.
     */
    public scripted = false;

    /**
     * Whether the walk is forced: its steps are taken as given, over tiles the map would refuse (a log across a
     * river, a rope between platforms), as 2004Scape's agility walk steps a player one tile a tick. Cleared with
     * the walk.
     */
    public forced = false;

    /** Whether the step may be taken: any for a forced walk, the map's say for a scripted one, the game's otherwise. */
    private stepAllowed(from: Position, to: Position): boolean {
        if (this.forced) {
            return true;
        }
        return this.scripted ? this.actor.pathfinding.canMoveTo(from, to) : this.actor.pathfinding.canStep(from, to);
    }

    /**
     * Whether no turn is left in the walk: every step still to take goes the same way, as on the last waypoint of a
     * route (2004Scape's isLastOrNoWaypoint), or there is no walk at all.
     */
    public onLastLeg(): boolean {
        let from: { x: number; y: number } = this.actor.position;
        let way: string | null = null;
        for (const step of this.queue) {
            const next = `${Math.sign(step.x - from.x)},${Math.sign(step.y - from.y)}`;
            if (way !== null && next !== way) {
                return false;
            }
            way = next;
            from = step;
        }
        return true;
    }

    public getLastPosition(): Position {
        if (this.queue.length === 0) {
            return this.actor.position;
        } else {
            return this.queue[this.queue.length - 1];
        }
    }

    /**
     * Adds the steps from the end of the walk to a tile, a tile at a time, straight then diagonal as the client
     * draws a waypoint. A step that cannot be taken ends the walk there: the actor walks up to it and stops, and
     * later waypoints are ignored, since they lay beyond it. A forced walk takes every step (set `forced` first).
     */
    public add(x: number, y: number, positionMetadata?: { [key: string]: any }): void {
        if (this.blocked) {
            return;
        }

        let lastPosition = this.getLastPosition();

        let diffX = x - lastPosition.x;
        let diffY = y - lastPosition.y;

        const stepsBetween = Math.max(Math.abs(diffX), Math.abs(diffY));

        for (let i = 0; i < stepsBetween; i++) {
            if (diffX !== 0) {
                diffX += diffX < 0 ? 1 : -1;
            }

            if (diffY !== 0) {
                diffY += diffY < 0 ? 1 : -1;
            }

            const newPosition = new Position(x - diffX, y - diffY, this.actor.position.level);

            if (!this.forced && !this.actor.pathfinding.canMoveTo(lastPosition, newPosition)) {
                this.blocked = true;
                return;
            }

            lastPosition = newPosition;
            newPosition.metadata = {
                ...newPosition.metadata,
                ...positionMetadata,
            };
            this.queue.push(newPosition);
        }
    }

    public moveIfAble(xDiff: number, yDiff: number): boolean {
        const position = this.actor.position;
        const newPosition = new Position(position.x + xDiff, position.y + yDiff, position.level);

        if (this.actor.pathfinding.canMoveTo(position, newPosition)) {
            this.clear();
            this.valid = true;
            this.add(newPosition.x, newPosition.y, { ignoreWidgets: true });
            return true;
        }

        return false;
    }

    public resetDirections(): void {
        this.actor.walkDirection = -1;
        this.actor.runDirection = -1;
    }

    public calculateDirection(diffX: number, diffY: number): number {
        if (diffX < 0) {
            if (diffY < 0) {
                return 5;
            } else if (diffY > 0) {
                return 0;
            } else {
                return 3;
            }
        } else if (diffX > 0) {
            if (diffY < 0) {
                return 7;
            } else if (diffY > 0) {
                return 2;
            } else {
                return 4;
            }
        } else {
            if (diffY < 0) {
                return 6;
            } else if (diffY > 0) {
                return 1;
            } else {
                return -1;
            }
        }
    }

    public process(): void {
        if (this.queue.length === 0 || !this.valid || this.actor.delayManager.isDelayed() || this.actor.isFrozen()) {
            this.resetDirections();
            return;
        }

        const walkPosition = this.queue.shift();
        if (!walkPosition) {
            return;
        }

        if (this.actor.metadata.faceActorClearedByWalking) {
            this.actor.clearFaceActor();
        }

        const originalPosition = this.actor.position;

        // An encounter the player may not leave refuses the step before it is taken
        if (!this.mayStepOnto(walkPosition)) {
            return;
        }

        if (this.stepAllowed(originalPosition, walkPosition)) {
            const oldChunk = activeWorld.chunkManager.getChunkForWorldPosition(originalPosition);
            const lastMapRegionUpdatePosition = this.actor.lastMapRegionUpdatePosition;

            const walkDiffX = walkPosition.x - originalPosition.x;
            const walkDiffY = walkPosition.y - originalPosition.y;
            const walkDir = this.calculateDirection(walkDiffX, walkDiffY);

            if (walkDir === -1) {
                this.resetDirections();
                return;
            }

            this.actor.lastMovementPosition = this.actor.position;
            this.actor.position = walkPosition;
            if (isPlayer(this.actor)) {
                this.actor.stepped(originalPosition, walkPosition, false);
            }

            let runDir = -1;

            // Process running if enabled and more steps exist
            const running = this.speed !== null ? this.speed === 'run' : isPlayer(this.actor) && this.actor.settings.runEnabled;
            if (running && this.queue.length !== 0) {
                const runPosition = this.queue.shift();
                if (runPosition && this.mayStepOnto(runPosition) && this.stepAllowed(walkPosition, runPosition)) {
                    const runDiffX = runPosition.x - walkPosition.x;
                    const runDiffY = runPosition.y - walkPosition.y;
                    runDir = this.calculateDirection(runDiffX, runDiffY);

                    if (runDir !== -1) {
                        this.actor.lastMovementPosition = this.actor.position;
                        this.actor.position = runPosition;
                        if (isPlayer(this.actor)) {
                            this.actor.stepped(walkPosition, runPosition, false);
                        }
                    }
                }
            }

            this.actor.walkDirection = walkDir;
            this.actor.runDirection = runDir;
            this.actor.faceDirection = runDir !== -1 ? runDir : walkDir;

            const newChunk = activeWorld.chunkManager.getChunkForWorldPosition(this.actor.position);
            this.movementEvent.next(this.actor.position);

            this.handleChunkUpdate(oldChunk, newChunk, originalPosition);
        } else {
            this.resetDirections();
            this.clear();
        }
    }

    /**
     * Handles chunk updates and region changes when an actor moves between chunks
     * @param oldChunk The chunk the actor is moving from
     * @param newChunk The chunk the actor is moving to
     * @param originalPosition The actor's original position before movement
     */
    private handleChunkUpdate(oldChunk: Chunk, newChunk: Chunk, originalPosition: Position): void {
        if (!oldChunk.equals(newChunk)) {
            if (isPlayer(this.actor)) {
                // Handle map region updates for players
                const mapDiffX = this.actor.position.x - this.actor.lastMapRegionUpdatePosition.chunkX * 8;
                const mapDiffY = this.actor.position.y - this.actor.lastMapRegionUpdatePosition.chunkY * 8;

                if (mapDiffX < 16 || mapDiffX > 87 || mapDiffY < 16 || mapDiffY > 87) {
                    this.actor.updateFlags.mapRegionUpdateRequired = true;
                    this.actor.lastMapRegionUpdatePosition = this.actor.position;
                }

                // Update chunk references
                oldChunk.removePlayer(this.actor);
                newChunk.addPlayer(this.actor);
                this.actor.metadata.updateChunk = { newChunk, oldChunk };

                // Call region change action
                this.actor.actionPipeline.call(
                    'region_change',
                    regionChangeActionFactory(this.actor, originalPosition, this.actor.position),
                );
            } else if (isNpc(this.actor)) {
                // Handle NPC chunk updates
                oldChunk.removeNpc(this.actor);
                newChunk.addNpc(this.actor);
            }
        }
    }

    /**
     * Whether the actor may step onto a tile: a player held by an encounter may not leave its bounds. A refused step
     * ends the walk there and tells the player why.
     */
    private mayStepOnto(position: Position): boolean {
        if (!isPlayer(this.actor) || this.actor.lock.mayStandOn(position)) {
            return true;
        }
        this.clear();
        this.resetDirections();
        this.actor.sendMessage(this.actor.lock.leaveRefusal);
        return false;
    }

    get valid(): boolean {
        return this._valid;
    }

    set valid(value: boolean) {
        this._valid = value;
    }
}
