import type { ActionCancelType } from '@engine/action/action-pipeline';
import { ActionPipeline } from '@engine/action/action-pipeline';
import { QueueableTask } from '@engine/action/pipe/task/queueable-task';
import type { DefensiveBonuses, OffensiveBonuses, SkillBonuses } from '@engine/config/item-config';
import type { Task } from '@engine/task/task';
import { TaskScheduler } from '@engine/task/task-scheduler';
import { TaskStackGroup } from '@engine/task/types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { directionFromIndex } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { logger } from '@runejs/common';
import { type Observable, Subject } from 'rxjs';
import { filter, take } from 'rxjs/operators';
import type { ActorMetadata } from './metadata';
import { Pathfinding } from './pathfinding';
import { Skills } from './skills';
import type { Animation, Graphic } from './update-flags';
import { UpdateFlags } from './update-flags';
import { isNpc } from './util';
import { WalkingQueue } from './walking-queue';
import { RequestTickOptions, TickQueue } from '@engine/world/actor/tick-queue';
import { DelayManager } from '@engine/world/actor/delay-manager';
import { Interaction, type InteractionRequest } from '@engine/world/actor/interaction';
import type { Interruption } from '@engine/world/actor/interruption';

/**
 * How long an actor keeps facing another actor before the face flag clears on its own: roughly twenty seconds.
 */
const FACE_ACTOR_AUTO_CLEAR_TICKS = 33;

export type ActorType = 'player' | 'npc';

/**
 * Handles an entity within the game world.
 */
export abstract class Actor {
    public readonly type: ActorType;
    public readonly updateFlags: UpdateFlags = new UpdateFlags();
    public readonly skills: Skills = new Skills(this);
    public readonly walkingQueue: WalkingQueue = new WalkingQueue(this);
    public readonly inventory: ItemContainer = new ItemContainer(28);
    public readonly bank: ItemContainer = new ItemContainer(376);
    public readonly actionPipeline = new ActionPipeline(this);
    public readonly delayManager = new DelayManager(this);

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

    /**
     * @deprecated - use new action system instead
     */
    public readonly actionsCancelled: Subject<ActionCancelType> = new Subject<ActionCancelType>();

    public pathfinding: Pathfinding = new Pathfinding(this);
    public lastMovementPosition: Position;

    protected randomMovementInterval;
    protected _instance: WorldInstance | null = null;

    /**
     * Is this actor currently active? If true, the actor will have its task queue processed.
     *
     * This is true for players that are currently logged in, and NPCs that are currently in the world.
     */
    protected active: boolean;

    /**
     * @deprecated - use new action system instead
     */
    private _busy: boolean = false;
    private _position: Position;
    private _lastMapRegionUpdatePosition: Position;
    private _worldIndex: number;
    private _walkDirection: number;
    private _runDirection: number;
    private _faceDirection: number;
    private _bonuses: { offensive: OffensiveBonuses; defensive: DefensiveBonuses; skill: SkillBonuses };

    private readonly scheduler = new TaskScheduler();

    protected constructor(actorType: ActorType) {
        this.type = actorType;
        this._walkDirection = -1;
        this._runDirection = -1;
        this._faceDirection = 6;
        this.clearBonuses();
    }

    public abstract equals(actor: Actor): boolean;

    /**
     * Records something the actor did on their own initiative that interrupts their weak scripts.
     */
    public interrupt(reason: Interruption): void {
        this.interruptions.next(reason);
    }

    /**
     * Walks the actor to something and acts on it when they get there, replacing whatever they were doing.
     */
    public interact(request: InteractionRequest): void {
        if (!this.active) {
            return;
        }

        this.interrupt('interaction');
        this.scheduler.stopGroup(TaskStackGroup.ACTION);
        this.interaction.start(request);
    }

    /**
     * Instantiate a task with the Actor instance and a set of arguments.
     *
     * @param taskClass The task class to instantiate. Must be a subclass of {@link Task}
     * @param args The arguments to pass to the task constructor
     *
     * If the task has a stack type of `NEVER`, other tasks in the same {@link TaskStackGroup} will be cancelled.
     */
    public enqueueTask(taskClass: new (actor: Actor) => Task, ...args: never[]): void;
    public enqueueTask<T1, T2, T3, T4, T5, T6>(
        taskClass: new (actor: Actor, arg1: T1, arg2: T2, arg3: T3, arg4: T4, arg5: T5, arg6: T6) => Task,
        args: [T1, T2, T3, T4, T5, T6],
    ): void;
    public enqueueTask<T1, T2, T3, T4, T5>(
        taskClass: new (actor: Actor, arg1: T1, arg2: T2, arg3: T3, arg4: T4, arg5: T5) => Task,
        args: [T1, T2, T3, T4, T5],
    ): void;
    public enqueueTask<T1, T2, T3, T4>(
        taskClass: new (actor: Actor, arg1: T1, arg2: T2, arg3: T3, arg4: T4) => Task,
        args: [T1, T2, T3, T4],
    ): void;
    public enqueueTask<T1, T2, T3>(taskClass: new (actor: Actor, arg1: T1, arg2: T2, arg3: T3) => Task, args: [T1, T2, T3]): void;
    public enqueueTask<T1, T2>(taskClass: new (actor: Actor, arg1: T1, arg2: T2) => Task, args: [T1, T2]): void;
    public enqueueTask<T1>(taskClass: new (actor: Actor, arg1: T1) => Task, args: [T1]): void;
    public enqueueTask<T>(taskClass: new (actor: Actor, ...args: T[]) => Task, args: T[]): void {
        if (!this.active) {
            logger.warn(`Attempted to instantiate task for inactive actor`);
            return;
        }

        if (args) {
            this.enqueueBaseTask(new taskClass(this, ...args));
        } else {
            this.enqueueBaseTask(new taskClass(this));
        }
    }

    /**
     * Adds a task to the actor's scheduler queue. These tasks will be stopped when they become inactive.
     *
     * If the task has a stack type of `NEVER`, other tasks in the same group will be cancelled.
     *
     * @param task The task to add
     */
    public enqueueBaseTask(task: Task): void {
        if (!this.active) {
            logger.warn(`Attempted to enqueue task for  inactive actor`);
            return;
        }

        this.scheduler.enqueue(task);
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
        this.metadata.teleporting = true;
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
            },
        };
    }

    public moveBehind(target: Actor): boolean {
        if (this.position.level !== target.position.level) {
            return false;
        }

        const distance = Math.floor(this.position.distanceBetween(target.position));
        if (distance > 16) {
            this.clearFaceActor();
            return false;
        }

        let ignoreDestination = true;
        let desiredPosition = target.position;
        if (target.lastMovementPosition) {
            desiredPosition = target.lastMovementPosition;
            ignoreDestination = false;
        }

        this.pathfinding.walkTo(desiredPosition, {
            pathingSearchRadius: distance + 2,
            ignoreDestination,
        });

        return true;
    }

    public follow(target: Actor): void {
        this.face(target, false, false, false);
        this.metadata.following = target;

        this.moveBehind(target);
        const subscription = target.walkingQueue.movementEvent.subscribe(() => {
            if (!this.moveBehind(target)) {
                // (Jameskmonger) actionsCancelled is deprecated, casting this to satisfy the typecheck for now
                this.actionsCancelled.next(null as unknown as ActionCancelType);
            }
        });

        this.actionsCancelled
            .pipe(
                filter(type => type !== 'pathing-movement'),
                take(1),
            )
            .subscribe(() => {
                subscription.unsubscribe();
                this.face(null);
                delete this.metadata.following;
            });
    }

    public walkTo(target: Actor): boolean;
    public walkTo(position: Position): boolean;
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
            this.updateFlags.faceActor = face;
            this.metadata.faceActor = face;
            this.metadata.faceActorClearedByWalking = clearedByWalking;

            if (autoClear) {
                schedule(FACE_ACTOR_AUTO_CLEAR_TICKS).then(() => this.clearFaceActor());
            }
        }

        if (clearWalkingQueue) {
            this.walkingQueue.clear();
            this.walkingQueue.valid = false;
        }
    }

    public clearFaceActor(): void {
        if (this.metadata.faceActor) {
            this.updateFlags.faceActor = 'CLEAR';
            this.metadata.faceActor = undefined;
        }
    }

    public playAnimation(animation: number | Animation | null): void {
        if (typeof animation === 'number') {
            animation = { id: animation, delay: 0 };
        }

        this.updateFlags.animation = animation;
    }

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

    public giveItem(item: number | Item): boolean {
        return this.inventory.add(item) !== null;
    }

    public giveBankItem(item: number | Item): boolean {
        return this.bank.add(item) !== null;
    }

    public hasItemInInventory(item: number | Item): boolean {
        return this.inventory.has(item);
    }

    public hasItemInBank(item: number | Item): boolean {
        return this.bank.has(item);
    }

    public hasItemOnPerson(item: number | Item): boolean {
        return this.hasItemInInventory(item);
    }

    public canMove(): boolean {
        if (this.delayManager.isDelayed()) {
            return false;
        }
        // In the future, there will undoubtedly be various reasons for the
        // actor to not be able to move, but for now we are returning true.
        return true;
    }

    public initiateRandomMovement(): void {
        this.enqueueBaseTask(
            new QueueableTask(
                [],
                this,
                () => {
                    this.moveSomewhere();
                    return {
                        callbackResult: true,
                        shouldContinueLooping: true,
                    };
                },
                null,
                null,
            ),
        );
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

        while (!movementAllowed) {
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
    }

    /**
     * Destroy this actor.
     *
     * This will stop the processing of its action queue.
     */
    protected destroy() {
        this.active = false;

        this.scheduler.clear();
        this.tickQueue.destroy();
        this.delayManager.destroy();
        this.interaction.destroy();
    }

    protected tick() {
        // Delays count down at the start of the tick, so a delay applied during a tick holds through the
        // input window that follows it, and a script awaiting its own delay resumes at the start of the
        // tick the delay ends, before the queue runs
        this.delayManager.tick();

        // A delayed actor skips everything in the queue but soft tasks
        this.tickQueue.tick();

        // Always process scheduler since it may have soft tasks
        this.scheduler.tick();

        this.walkingQueue.process();

        // After moving, so that arriving and acting happen in the same tick as the last step
        this.interaction.tick();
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

    public get position(): Position {
        return this._position;
    }

    public set position(value: Position) {
        if (!this._position) {
            this._lastMapRegionUpdatePosition = value;
        }

        this._position = value;
    }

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

    public get busy(): boolean {
        return this._busy;
    }

    public set busy(value: boolean) {
        this._busy = value;
    }

    public get instance(): WorldInstance {
        return this._instance || activeWorld.globalInstance;
    }

    public set instance(value: WorldInstance | null) {
        this._instance = value;
    }

    public get bonuses(): { offensive: OffensiveBonuses; defensive: DefensiveBonuses; skill: SkillBonuses } {
        return this._bonuses;
    }
}
