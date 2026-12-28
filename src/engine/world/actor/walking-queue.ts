import { regionChangeActionFactory } from '@engine/action/pipe/region-change.action';
import { activeWorld } from '@engine/world';
import { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Chunk } from '@engine/world/map/chunk';
import { Subject } from 'rxjs';
import { Position } from '../position';
import type { Actor } from './actor';
import { turnClock } from './tick-queue';

/** A tile of a walk, and whether it is one the walk was sent to, or was as near as it could come: not one that only lies between two such. */
interface Step {
    to: Position;
    isCorner: boolean;
}

/**
 * Controls an actor's movement.
 */
export class WalkingQueue {
    public readonly movementEvent = new Subject<Position>();
    public readonly movementEvent$ = this.movementEvent.asObservable();

    private queue: Step[];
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
    /**
     * Whether a player runs this walk though they are set to walk: they held Ctrl as they clicked (Jagex's Knowledge Base,
     * 2 November 2006). Every click says it anew. It outlives {@link clear}, since an interaction lays out its own way to what
     * was clicked, and is over the first turn that takes no step, or with less than a hundredth of the run energy left (Lost
     * City 377's tempRun). The run setting, and its button, stay as they are.
     */
    public runsThisWalk = false;

    public constructor(private readonly actor: Actor) {
        this.queue = [];
        this._valid = false;
    }

    public moving(): boolean {
        return this.queue.length !== 0;
    }

    /**
     * Whether an NPC had a step to take in its last turn and stood still for somebody in the way. Its walk is not over: the step is tried again
     * every turn (Lost City 377, PathingEntity.validateAndAdvanceStep), and 790 of 1,420 so held up in OSRS recordings went on in the very
     * next tick once the way was free.
     */
    public heldUp = false;

    public clear(): void {
        this.queue = [];
        this.heldUp = false;
        this.blocked = false;
        this.scripted = false;
        this.forced = false;
        this.choice = null;
    }

    /** What picks the next step once the actor's turn to move has come ({@link chooseInTurn}). */
    private choice: (() => Position | null) | null = null;

    /**
     * Leaves the next step to be picked in the very turn it is taken, in place of the walk there was: of the actors who move before this
     * one in the tick, some may stand in the way by then. The choice is asked once, and not while the actor is held; null takes no step.
     */
    public chooseInTurn(choice: () => Position | null): void {
        this.clear();
        this.choice = choice;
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

    /** Whether the actor takes two steps a turn: a script's say, or else a player's, by their run setting or for this walk. */
    public runs(): boolean {
        if (this.speed !== null) {
            return this.speed === 'run';
        }
        return isPlayer(this.actor) && (this.actor.settings.runEnabled || this.runsThisWalk);
    }

    /** Whether the ground lets the actor take the step: by where it walks, and for a scripted walk by land as well, wherever it keeps to by itself. */
    private groundLets(from: Position, to: Position): boolean {
        const { pathfinding } = this.actor;
        return pathfinding.groundLets(from, to) || (this.scripted && pathfinding.canMoveTo(from, to));
    }

    /** Whether the step may be taken: any for a forced walk, the map's say for a scripted one, the game's otherwise. */
    private stepAllowed(from: Position, to: Position): boolean {
        if (this.forced) {
            return true;
        }
        return this.scripted ? this.groundLets(from, to) : this.actor.pathfinding.canStep(from, to);
    }

    public getLastPosition(): Position {
        if (this.queue.length === 0) {
            return this.actor.position;
        } else {
            return this.queue[this.queue.length - 1].to;
        }
    }

    /**
     * Adds the steps from the end of the walk to a tile, a tile at a time, diagonal then straight as the client draws a
     * waypoint. A diagonal that cannot be taken is stepped along x, or else along y, and the walk goes on from there, as the
     * game's engine has it (Lost City 377, PathingEntity.takeStep): a player who runs as they click has their walk worked out
     * from a tile they have left by the time it is here. With no step to take the walk ends there: the actor walks up to it and
     * stops, and later waypoints are ignored, since they lay beyond it. A forced walk takes every step (set `forced` first).
     */
    public add(x: number, y: number, positionMetadata?: { [key: string]: any }): void {
        if (this.blocked) {
            return;
        }

        this.layFrom(this.getLastPosition(), x, y, positionMetadata);
        const last = this.queue.at(-1);
        if (last) {
            last.isCorner = true;
        }
    }

    private layFrom(from: Position, x: number, y: number, positionMetadata?: { [key: string]: any }): void {
        let last = from;
        while (last.x !== x || last.y !== y) {
            const next = this.stepToward(last, x, y);
            if (!next) {
                this.blocked = true;
                return;
            }
            next.metadata = { ...next.metadata, ...positionMetadata };
            this.queue.push({ to: next, isCorner: false });
            last = next;
        }
    }

    /** The next tile from one toward another, or null when none can be stepped onto. Each is nearer than the last, so a walk ends. */
    private stepToward(from: Position, x: number, y: number): Position | null {
        const dx = Math.sign(x - from.x);
        const dy = Math.sign(y - from.y);
        const { level } = this.actor.position;
        const ways =
            dx !== 0 && dy !== 0 && !this.forced
                ? [
                      [dx, dy],
                      [dx, 0],
                      [0, dy],
                  ]
                : [[dx, dy]];
        for (const [stepX, stepY] of ways) {
            const to = new Position(from.x + stepX, from.y + stepY, level);
            if (this.forced || this.groundLets(from, to)) {
                return to;
            }
        }
        return null;
    }

    public moveIfAble(xDiff: number, yDiff: number): boolean {
        const position = this.actor.position;
        const newPosition = new Position(position.x + xDiff, position.y + yDiff, position.level);

        if (this.groundLets(position, newPosition)) {
            this.clear();
            this.valid = true;
            this.add(newPosition.x, newPosition.y, { ignoreWidgets: true });
            return true;
        }

        return false;
    }

    /** The world tick of the last step taken, and of the last that a script took ({@link stepOnto}). */
    private steppedOn: number | null = null;
    private scriptSteppedOn: number | null = null;

    /**
     * A script's own step in the actor's turn, one tile, over whatever stands in the way: the game's `p_teleport` onto
     * the next tile, which the client shows as a walk (a crop stepped onto as it is picked). It is taken at once, so the
     * script may hold the actor from this tick on. Whether it was: not onto a tile further off, nor in a tick that has
     * had a step already, since the client is told of one a tick, nor where an encounter keeps the player.
     */
    public stepOnto(to: Position): boolean {
        return this.scriptedStep(to, 1);
    }

    /** The same onto a tile two off, which the client shows as a run whatever the actor's own pace (OSRS recording 3209, t11751). */
    public runOnto(to: Position): boolean {
        const own = this.speed;
        this.speed = 'run';
        const taken = this.scriptedStep(to, 2);
        this.speed = own;
        return taken;
    }

    private scriptedStep(to: Position, reach: 1 | 2): boolean {
        const { x, y } = this.actor.position;
        const distance = Math.max(Math.abs(to.x - x), Math.abs(to.y - y));
        this.clear();
        if (distance !== reach || !turnClock.inProgress || this.steppedOn === turnClock.tick) {
            return false;
        }
        this._valid = true;
        this.forced = true;
        this.add(to.x, to.y);
        this.takeStep();
        this.clear();
        const taken = this.actor.position.x === to.x && this.actor.position.y === to.y;
        this.scriptSteppedOn = taken ? turnClock.tick : null;
        return taken;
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
        // A script's step was this turn's: its direction is still to be sent, and no other is taken
        if (this.scriptSteppedOn === turnClock.tick && turnClock.inProgress) {
            return;
        }
        const { delayManager } = this.actor;
        const held = delayManager.isDelayed() || delayManager.holdsFeet() || this.actor.isFrozen();
        if (this.choice && !held) {
            const step = this.choice();
            this.clear();
            if (step) {
                this.valid = true;
                this.add(step.x, step.y);
            }
        }
        if (this.queue.length === 0 || !this.valid || held) {
            this.resetDirections();
            if (this.queue.length === 0) {
                this.runsThisWalk = false;
            }
            return;
        }
        this.takeStep();
    }

    /**
     * Whether the walk goes on from a tile in this turn, as far as others are concerned: a wall in its way is not asked about here. An NPC with
     * somebody in its way goes round where the step was a slanting one, along x or else along y, and makes for the same corners from there (Lost
     * City 377, PathingEntity.takeStep). With no way round it waits, its walk as it was, and also for as long as somebody speaks with it then. A
     * player does not wait: their walk ends, as at a wall.
     */
    private goesOnFrom(from: Position): boolean {
        if (this.heldUp && isNpc(this.actor) && this.actor.mindsSomebody) {
            return false;
        }
        this.heldUp = false;
        const { pathfinding } = this.actor;
        const next = this.queue.at(0)?.to;
        if (
            !next ||
            !isNpc(this.actor) ||
            this.forced ||
            this.scripted ||
            pathfinding.canStep(from, next) ||
            !pathfinding.canStep(from, next, 0)
        ) {
            return true;
        }
        const aside = pathfinding.naiveStep(from, next);
        if (!aside) {
            this.heldUp = true;
            return false;
        }
        const corners = this.queue.filter(({ isCorner }) => isCorner);
        const { blocked } = this;
        this.queue = [{ to: aside, isCorner: false }];
        this.blocked = false;
        for (const { to } of corners) {
            this.add(to.x, to.y);
        }
        this.blocked ||= blocked;
        return true;
    }

    /** The next step of the walk, and at a run the one after it. */
    private takeStep(): void {
        if (!this.goesOnFrom(this.actor.position)) {
            this.resetDirections();
            return;
        }
        const walkPosition = this.queue.shift()?.to;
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

            this.steppedOn = turnClock.tick;
            this.actor.lastMovementPosition = this.actor.position;
            this.actor.position = walkPosition;
            if (isPlayer(this.actor)) {
                this.actor.stepped(originalPosition, walkPosition, false);
            }

            let runDir = -1;

            // Process running if enabled and more steps exist
            if (this.runs() && this.queue.length !== 0 && this.goesOnFrom(walkPosition)) {
                const runPosition = this.queue.shift()?.to;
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

            // It has moved, if only by one step of two
            this.heldUp = false;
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
                // The step may have been its last, onto something that killed it: gone, it would stay on the chunk for good
                if (this.actor.inWorld) {
                    newChunk.addNpc(this.actor);
                }
            }
        }
    }

    /**
     * Whether the actor may step onto a tile: a player held by an encounter may not leave its bounds. A refused step
     * ends the walk there and tells the player why, if there is anything to say.
     */
    private mayStepOnto(position: Position): boolean {
        if (!isPlayer(this.actor) || this.actor.lock.mayStandOn(position)) {
            return true;
        }
        this.clear();
        this.resetDirections();
        const { leaveRefusal } = this.actor.lock;
        if (leaveRefusal) {
            this.actor.sendMessage(leaveRefusal);
        }
        return false;
    }

    get valid(): boolean {
        return this._valid;
    }

    set valid(value: boolean) {
        this._valid = value;
    }
}
