import { ActionPipeline } from '@engine/action/action-pipeline';
import type { DefensiveBonuses, OffensiveBonuses, SkillBonuses } from '@engine/config/item-config';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { DelayManager } from '@engine/world/actor/delay-manager';
import { Interaction, type InteractionRequest } from '@engine/world/actor/interaction';
import type { Interruption } from '@engine/world/actor/interruption';
import { RequestTickOptions, TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { directionFromIndex } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import type { MoveRestrict } from '@engine/world/map/move-restrict';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { QuadtreeKey } from '@engine/world/world';
import { logger } from '@runejs/common';
import type Quadtree from 'quadtree-lib';
import { type Observable, Subject } from 'rxjs';
import type { ActorMetadata } from './metadata';
import { Pathfinding } from './pathfinding';
import { Skills } from './skills';
import type { Animation, Graphic } from './update-flags';
import { UpdateFlags } from './update-flags';
import { isNpc } from './util';
import { WalkingQueue } from './walking-queue';

/**
 * How long an actor keeps facing another actor before the face flag clears on its own: roughly twenty seconds.
 */
const FACE_ACTOR_AUTO_CLEAR_TICKS = 33;

/**
 * How many tiles a wandering actor tries before it stays put this tick.
 */
const MAX_WANDER_TRIES = 20;
export type ActorType = 'player' | 'npc';

/**
 * Handles an entity within the game world.
 */
/** Lets the promise work a queue's resolutions started run to its end: everything already queued, and its own. */
export const queueSettled = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

export abstract class Actor {
    public readonly type: ActorType;
    public readonly updateFlags: UpdateFlags = new UpdateFlags();
    public readonly skills: Skills = new Skills(this);
    public readonly walkingQueue: WalkingQueue = new WalkingQueue(this);
    public readonly inventory: ItemContainer = new ItemContainer(28);
    public readonly bank: ItemContainer = new ItemContainer(376);
    public readonly actionPipeline = new ActionPipeline(this);
    public readonly delayManager = new DelayManager(this);
    private frozenUntil = Number.NEGATIVE_INFINITY;

    private readonly leaveListeners = new Set<() => void>();
    private _hasLeft = false;
    /** Takes off the listener that ends the facing of another actor when that one leaves. */
    private stopFacing: (() => void) | null = null;

    private readonly interruptions = new Subject<Interruption>();

    /**
     * Fires when the actor does something on their own initiative that interrupts their weak scripts, such as
     * clicking to walk. Movement that an action scripts for them is not an interruption.
     */
    public readonly interrupted$: Observable<Interruption> = this.interruptions.asObservable();

    public readonly tickQueue: TickQueue = new TickQueue(this);

    /**
     * What the actor is walking to and will act on when they get there.
     */
    public readonly interaction: Interaction = new Interaction(this);

    /**
     * The map of available metadata for this actor.
     *
     * You cannot guarantee that this will be populated with data, so you should always check for the existence of the
     * metadata you are looking for before using it.
     *
     * @author jameskmonger
     */
    public readonly metadata: Partial<ActorMetadata> = {};

    public pathfinding: Pathfinding = new Pathfinding(this);
    /** The tile they last stepped from, which whoever follows them makes for; the one west of them where they were put down, by a teleport. */
    public lastMovementPosition: Position;

    protected _instance: WorldInstance | null = null;

    /**
     * Is this actor currently active? If true, the actor will have its task queue processed.
     *
     * This is true for players that are currently logged in, and NPCs that are currently in the world.
     */
    protected active: boolean;

    private wandering = false;
    private _position: Position;
    /** Where the world's searches have the actor, while it is in the world. */
    private mapEntry: { map: Quadtree<QuadtreeKey>; key: QuadtreeKey } | null = null;
    private _lastMapRegionUpdatePosition: Position;
    private _worldIndex: number;
    private _walkDirection: number;
    private _runDirection: number;
    private _faceDirection: number;
    private _bonuses: { offensive: OffensiveBonuses; defensive: DefensiveBonuses; skill: SkillBonuses };

    protected constructor(actorType: ActorType) {
        this.type = actorType;
        this._walkDirection = -1;
        this._runDirection = -1;
        this._faceDirection = 6;
        this.clearBonuses();
    }

    public abstract equals(actor: Actor): boolean;

    /**
     * Shows words over the actor's head for a few seconds, as a shout or a cutscene line rather than chat.
     */
    public abstract overhead(text: string): void;

    /**
     * Records something the actor did on their own initiative that interrupts their weak scripts.
     */
    public interrupt(reason: Interruption): void {
        // A delay ignores the actor's own input; an interface still opens and closes under it
        if (reason !== 'interface' && this.delayManager.isDelayed()) {
            return;
        }
        this.interruptions.next(reason);
    }

    /**
     * Walks the actor to something and acts on it when they get there, replacing whatever they were doing.
     */
    public interact(request: InteractionRequest): void {
        // "While a delay is active, entity interactions do not get processed."
        if (!this.active || this.delayManager.isDelayed()) {
            return;
        }

        this.interrupt('interaction');
        this.interaction.start(request);
    }

    /**
     * Instantly teleports the actor to the specified location.
     * @param newPosition The actor's new position.
     */
    public teleport(newPosition: Position): void {
        this.interaction.cancel();
        this.walkingQueue.clear();
        this.metadata['lastPosition'] = this.position.copy();
        this.position = newPosition;
        this.isPutDown();
        this.metadata.teleporting = true;
    }

    /** Nobody who follows them goes back to where they were before (Lost City 377's engine, PathingEntity.ts, teleport: lastStepX). */
    protected isPutDown(): void {
        const { x, y, level } = this.position;
        this.lastMovementPosition = new Position(x - 1, y, level);
    }

    public clearBonuses(): void {
        this._bonuses = {
            offensive: {
                speed: 0,
                stab: 0,
                slash: 0,
                crush: 0,
                magic: 0,
                ranged: 0,
            },
            defensive: {
                stab: 0,
                slash: 0,
                crush: 0,
                magic: 0,
                ranged: 0,
            },
            skill: {
                strength: 0,
                prayer: 0,
                ranged_strength: 0,
                magic_damage: 0,
            },
        };
    }

    /**
     * Follows the other actor until something else is done: every turn a step towards the tile they last stepped
     * from, walked as the game walks a follow (2004Scape's op3), facing them throughout.
     */
    public follow(target: Actor): void {
        this.interact({
            target: { kind: 'actor', actor: target },
            pursuit: 'follow',
            repeat: true,
            arriveDelay: false,
            reach: () => false,
            run: () => undefined,
        });
    }

    public walkTo(target: Actor | Position): boolean {
        const desiredPosition = target instanceof Position ? target : target.position;

        const distance = Math.floor(this.position.distanceBetween(desiredPosition));

        if (distance <= 1) {
            return false;
        }

        if (distance > 16) {
            this.clearFaceActor();
            this.metadata.faceActorClearedByWalking = true;
            return false;
        }

        this.pathfinding.walkTo(desiredPosition, {
            pathingSearchRadius: distance + 2,
            ignoreDestination: true,
        });

        return true;
    }

    /** Counts the times the actor was turned to another, so that a look's own end ends no later one. */
    protected looks = 0;

    public face(
        face: Position | Actor | null,
        clearWalkingQueue: boolean = true,
        autoClear: boolean = true,
        clearedByWalking: boolean = true,
    ): void {
        if (face === null) {
            this.clearFaceActor();
            this.updateFlags.facePosition = null;
            return;
        }

        if (face instanceof Position) {
            this.updateFlags.facePosition = face;
        } else if (face instanceof Actor) {
            this.stopFacing?.();
            this.updateFlags.faceActor = face;
            this.metadata.faceActor = face;
            // Gone, they are not to be faced: the client knows them by a number that someone else gets
            this.stopFacing = face.onLeave(() => this.clearFaceActor());
            this.metadata.faceActorClearedByWalking = clearedByWalking;

            const look = ++this.looks;
            if (autoClear) {
                schedule(FACE_ACTOR_AUTO_CLEAR_TICKS).then(() => {
                    // Not a later look, at somebody else or held on purpose
                    if (this.looks === look) {
                        this.clearFaceActor();
                    }
                });
            }
        }

        if (clearWalkingQueue) {
            this.walkingQueue.clear();
            this.walkingQueue.valid = false;
        }
    }

    /** Tells the clients once more whom this one faces, if anybody: whom it is or whom it looks at has another number for them. */
    public faceAgain(): void {
        this.updateFlags.faceActor = this.metadata.faceActor ?? this.updateFlags.faceActor;
    }

    public clearFaceActor(): void {
        if (this.metadata.faceActor) {
            this.updateFlags.faceActor = 'CLEAR';
            this.metadata.faceActor = undefined;
        }
        this.stopFacing?.();
        this.stopFacing = null;
    }

    /** Plays a movement in the coming update; null ends the one being played, as {@link stopAnimation} does. */
    public playAnimation(animation: number | Animation | null): void {
        if (animation === null) {
            this.stopAnimation();
            return;
        }

        if (typeof animation === 'number') {
            animation = { id: animation, delay: 0 };
        }

        this.updateFlags.animation = animation;
    }

    /**
     * Ends the movement being played. One whose last picture is held, or that goes round, needs it: the client leaves it only for another
     * of at least its priority.
     */
    public stopAnimation(): void {
        this.updateFlags.animation = { id: -1, delay: 0 };
    }

    public playGraphics(graphics: number | Graphic): void {
        if (typeof graphics === 'number') {
            graphics = { id: graphics, delay: 0, height: 120 };
        }

        this.updateFlags.graphics = graphics;
    }

    public stopGraphics(): void {
        this.updateFlags.graphics = { id: -1, delay: 0, height: 120 };
    }

    public removeItem(slot: number): void {
        this.inventory.remove(slot);
    }

    public removeBankItem(slot: number): void {
        this.bank.remove(slot);
    }

    public giveItem(item: number | string | Item): boolean {
        return this.inventory.add(item) !== null;
    }

    public giveBankItem(item: number | string | Item): boolean {
        return this.bank.add(item) !== null;
    }

    public hasItemInInventory(item: number | string | Item): boolean {
        return this.inventory.has(item);
    }

    public hasItemInBank(item: number | string | Item): boolean {
        return this.bank.has(item);
    }

    public hasItemOnPerson(item: number | string | Item): boolean {
        return this.hasItemInInventory(item);
    }

    public canMove(): boolean {
        if (this.delayManager.isDelayed() || this.delayManager.holdsFeet() || this.isFrozen()) {
            return false;
        }
        return true;
    }

    /**
     * Holds the actor where they stand for the given ticks, as a binding spell does. They may still act and
     * fight; only their feet are held. A player who tries to walk is told `line`, the binding spells' unless given.
     * The walk they were on is over: they do not take it up again once free (Lost City 377, `p_walk(coord)` of
     * whoever is held).
     */
    public freeze(ticks: number, line: string = 'A magical force stops you from moving.'): void {
        this.frozenUntil = this.tickQueue.currentTick + ticks;
        this.frozenLine = line;
        this.walkingQueue.clear();
        this.interaction.hold();
    }

    /** What a player held by the last freeze is told when they try to walk. */
    public frozenLine: string = '';

    /**
     * Whether a freeze holds the actor in this tick; asked between ticks, by a click, in the coming one, which the click is
     * played in and the queue has not counted yet.
     */
    public isFrozen(): boolean {
        const tick = this.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
        return tick < this.frozenUntil;
    }

    /**
     * The tick the actor may move again after a freeze; the actor is frozen while the current tick is below it.
     */
    public get frozenUntilTick(): number {
        return this.frozenUntil;
    }

    /**
     * Something gave the actor work that cannot wait (a queued task that is not pausable, a delay, an interaction):
     * an NPC that skipped its turns while nobody was near takes them again (Npc.mayPause). Nothing for a player.
     */
    public wake(): void {}

    /**
     * Wanders at random, a step considered every tick, for as long as the actor is in the world and nothing has
     * called {@link haltRandomMovement}.
     */
    public initiateRandomMovement(): void {
        if (this.wandering) {
            return;
        }
        this.wandering = true;

        const wander = async (): Promise<void> => {
            while (this.active && this.wandering) {
                this.moveSomewhere();
                try {
                    // May wait while nobody is near: wandering unseen changes nothing anyone sees
                    await this.tickQueue.requestTicks({ ticks: 1, pausable: true });
                } catch {
                    return;
                }
            }
        };

        wander();
    }

    /**
     * Stops the random wandering; a background character's sheet says where it goes instead. A step somebody was in the way of is given up
     * with it: it would be taken later, in the middle of what the actor was halted for.
     */
    public haltRandomMovement(): void {
        this.stopWandering();
        if (this.walkingQueue.heldUp) {
            this.walkingQueue.clear();
        }
    }

    /** The wandering alone: a walk the actor was sent on goes on. */
    protected stopWandering(): void {
        this.wandering = false;
    }

    public moveSomewhere(): void {
        if (!this.canMove()) {
            return;
        }

        if (isNpc(this)) {
            const nearbyPlayers = activeWorld.findNearbyPlayers(this.position, 24, this.instance.instanceId);
            if (nearbyPlayers.length === 0) {
                // No need for this actor to move if there are no players nearby to witness it, save some memory. :)
                return;
            }
        }

        const movementChance = Math.floor(random() * 10);

        if (movementChance < 7) {
            return;
        }

        let px = this.position.x;
        let py = this.position.y;
        let movementAllowed = false;
        // Tries are bounded: an NPC led far from its spawn (beyond its radius and the four tiles a try can reach)
        // could never roll a tile within bounds, and an unbounded loop would hang the tick
        let tries = 0;

        while (!movementAllowed) {
            if (tries++ === MAX_WANDER_TRIES) {
                return;
            }
            px = this.position.x;
            py = this.position.y;

            const moveXChance = Math.floor(random() * 10);

            if (moveXChance > 6) {
                const moveXAmount = Math.floor(random() * 5);
                const moveXMod = Math.floor(random() * 2);

                if (moveXMod === 0) {
                    px -= moveXAmount;
                } else {
                    px += moveXAmount;
                }
            }

            const moveYChance = Math.floor(random() * 10);

            if (moveYChance > 6) {
                const moveYAmount = Math.floor(random() * 5);
                const moveYMod = Math.floor(random() * 2);

                if (moveYMod === 0) {
                    py -= moveYAmount;
                } else {
                    py += moveYAmount;
                }
            }

            let valid = true;

            if (!this.withinBounds(px, py)) {
                valid = false;
            }

            movementAllowed = valid;
        }

        if (px !== this.position.x || py !== this.position.y) {
            this.walkingQueue.clear();
            this.walkingQueue.valid = true;
            this.walkingQueue.add(px, py);
        }
    }

    public forceMovement(direction: number, steps: number): void {
        if (!this.canMove()) {
            return;
        }

        let px = this.position.x;
        let py = this.position.y;
        let movementAllowed = false;

        while (!movementAllowed) {
            px = this.position.x;
            py = this.position.y;

            const movementDirection = directionFromIndex(direction);
            if (!movementDirection) {
                return;
            }
            let valid = true;
            for (let step = 0; step < steps; step++) {
                px += movementDirection.deltaX;
                py += movementDirection.deltaY;

                if (!this.withinBounds(px, py)) {
                    valid = false;
                }
            }

            movementAllowed = valid;
        }

        if (px !== this.position.x || py !== this.position.y) {
            this.walkingQueue.clear();
            this.walkingQueue.valid = true;
            this.walkingQueue.add(px, py);
        }
    }

    public withinBounds(x: number, y: number): boolean {
        return true;
    }

    /**
     * Initialise the actor.
     */
    protected init() {
        this.active = true;
        this.occupy();
    }

    /** Whether the actor is in the world: from its arrival until it leaves (a player logs out, an NPC is removed). */
    public get inWorld(): boolean {
        return this.active;
    }

    /** How many tiles across the actor stands: one, and more for big NPCs. */
    public get size(): number {
        return 1;
    }

    /**
     * The flags the actor puts on the tiles it stands on ({@link Occupancy}): none by default. Read when it takes
     * them, so a change in what an NPC is takes effect at its next step.
     */
    protected get occupancyFlags(): number {
        return 0;
    }

    /** The flags that stop the actor stepping onto a tile ({@link Occupancy}): none by default. */
    public get stoppedByFlags(): number {
        return 0;
    }

    /** Where the actor walks ({@link MoveRestrict}): as everybody, by default. */
    public get moveRestrict(): MoveRestrict {
        return 'normal';
    }

    /** What the actor has marked, to clear exactly that when it leaves, whatever has changed about it since. */
    private occupied: { instance: WorldInstance; x: number; y: number; level: number; size: number; flags: number } | null = null;

    /** Whether it has been taken off the map: from then on it stands on nothing, wherever a script still moves it. */
    private hasLeftMap = false;

    /** Marks the tiles under the actor, when it is in the world. */
    protected occupy(): void {
        if (!this.active || this.hasLeftMap || !this._position) {
            return;
        }
        const flags = this.occupancyFlags;
        if (flags === 0) {
            return;
        }
        const { x, y, level } = this._position;
        const instance = this.instance;
        const size = this.size;
        instance.occupancy.mark(x, y, level, size, flags);
        this.occupied = { instance, x, y, level, size, flags };
    }

    /** Clears what the actor marked. */
    protected vacate(): void {
        const occupied = this.occupied;
        if (!occupied) {
            return;
        }
        occupied.instance.occupancy.clear(occupied.x, occupied.y, occupied.level, occupied.size, occupied.flags);
        this.occupied = null;
    }

    /**
     * Destroy this actor.
     *
     * This will stop the processing of its action queue.
     */
    /**
     * Calls the listener once when the actor leaves the world: a player logs out, an NPC dies or is removed. Whoever
     * keeps an actor longer than a moment lets go of it here, or it is never freed. Returns what takes the listener off.
     */
    public onLeave(listener: () => void): () => void {
        this.leaveListeners.add(listener);
        return () => this.leaveListeners.delete(listener);
    }

    /** Whether the actor has been in the world and left it. A player who comes back, or an NPC, is a new actor. */
    public get hasLeft(): boolean {
        return this._hasLeft;
    }

    protected destroy() {
        this.vacate();
        this.active = false;
        this._hasLeft = true;
        for (const listener of [...this.leaveListeners]) {
            listener();
        }
        this.leaveListeners.clear();

        this.tickQueue.destroy();
        this.delayManager.destroy();
        this.interaction.destroy();
    }

    protected async tick(): Promise<void> {
        // Delays count down at the start of the tick, so a delay applied during a tick holds through the
        // input window that follows it, and a script awaiting its own delay resumes at the start of the
        // tick the delay ends, before the queue runs
        this.delayManager.tick();

        // A delayed actor skips everything in the queue but soft tasks
        this.tickQueue.tick();

        // What the queue let go lands before the actor acts, as 2004Scape's engine runs an NPC's queue before its
        // mode: a hit due this turn (and the flinch or death it brings) comes before the swing it might stop. The
        // queue resolves promises; what they run settles first
        await queueSettled();

        // The turn's movement is the interaction's to take: it checks reach, steps, and checks again
        this.actedIn = turnClock.tick;
        this.interaction.tick();
    }

    /** The world tick the actor's own doings (what was clicked) last had their turn in. */
    private actedIn: number | null = null;

    /**
     * Whether what runs now is the actor's script gone on from its pause (`p_delay`): in the actor's turn, ahead of what was clicked.
     * What such a script queues for no ticks on is still this tick's: the game goes on with a script first, plays the queue after it,
     * and the click last (Lost City 377's engine, World.processPlayers). What a click queues is the next tick's.
     */
    protected get goesOnFromPause(): boolean {
        return turnClock.inProgress && this.tickQueue.hadTurn && this.actedIn !== turnClock.tick;
    }

    /**
     * Request a tick delay for an action
     * @param ticks Number of ticks to wait
     * @param options Additional options for the tick request
     */
    public async requestTickDelay(ticks: number, options: Omit<RequestTickOptions, 'ticks'> = {}): Promise<void> {
        return this.tickQueue.requestTicks({
            ...options,
            ticks,
        });
    }

    /**
     * Puts the actor where searches of the map find it, there to be moved along with its position. The world does it
     * as it registers an actor: one only made, or waiting to come back to life, is near nobody.
     */
    public enterMap(map: Quadtree<QuadtreeKey>): void {
        this.leaveSearches();
        this.hasLeftMap = false;
        this.mapEntry = { map, key: { x: this._position.x, y: this._position.y, actor: this } };
        map.push(this.mapEntry.key);
    }

    /**
     * Takes the actor out of the searches and off the tiles it stands on, for good: a later change of its position brings it back to
     * neither. Left marked, a tile would hold up whoever comes by, with nobody to be seen there.
     */
    public leaveMap(): void {
        this.leaveSearches();
        this.vacate();
        this.hasLeftMap = true;
    }

    private leaveSearches(): void {
        if (this.mapEntry) {
            this.mapEntry.map.remove(this.mapEntry.key);
            this.mapEntry = null;
        }
    }

    public get position(): Position {
        return this._position;
    }

    public set position(value: Position) {
        if (!this._position) {
            this._lastMapRegionUpdatePosition = value;
        }

        // Off the tiles it stood on and onto the new ones, a step at a time as the game does it
        this.vacate();
        this._position = value;
        this.occupy();
        if (this.mapEntry) {
            this.enterMap(this.mapEntry.map);
        }
    }

    /** Where the player stood when their client was last sent a map: what it counts tiles from, whatever has been asked for since. */
    public get lastMapRegionUpdatePosition(): Position {
        return this._lastMapRegionUpdatePosition;
    }

    public set lastMapRegionUpdatePosition(value: Position) {
        this._lastMapRegionUpdatePosition = value;
    }

    public get worldIndex(): number {
        return this._worldIndex;
    }

    public set worldIndex(value: number) {
        this._worldIndex = value;
    }

    public get walkDirection(): number {
        return this._walkDirection;
    }

    public set walkDirection(value: number) {
        this._walkDirection = value;
    }

    public get runDirection(): number {
        return this._runDirection;
    }

    public set runDirection(value: number) {
        this._runDirection = value;
    }

    public get faceDirection(): number {
        return this._faceDirection;
    }

    public set faceDirection(value: number) {
        this._faceDirection = value;
    }

    public get instance(): WorldInstance {
        return this._instance || activeWorld.globalInstance;
    }

    public set instance(value: WorldInstance | null) {
        this.vacate();
        this._instance = value;
        this.occupy();
    }

    public get bonuses(): { offensive: OffensiveBonuses; defensive: DefensiveBonuses; skill: SkillBonuses } {
        return this._bonuses;
    }
}
