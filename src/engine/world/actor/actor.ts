import { ActionPipeline } from '@engine/action/action-pipeline';
import type { DefensiveBonuses, OffensiveBonuses, SkillBonuses } from '@engine/config/item-config';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { DelayManager } from '@engine/world/actor/delay-manager';
import { Interaction, type InteractionRequest } from '@engine/world/actor/interaction';
import type { Interruption } from '@engine/world/actor/interruption';
import { RequestTickOptions, TickQueue } from '@engine/world/actor/tick-queue';
import { directionFromIndex } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { logger } from '@runejs/common';
import { type Observable, Subject } from 'rxjs';
import { take } from 'rxjs/operators';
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
                ranged_strength: 0,
                magic_damage: 0,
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
        const stop = (): void => {
            subscription.unsubscribe();
            interrupted.unsubscribe();
            this.face(null);
            delete this.metadata.following;
        };
        const subscription = target.walkingQueue.movementEvent.subscribe(() => {
            if (!this.moveBehind(target)) {
                stop();
            }
        });
        const interrupted = this.interrupted$.pipe(take(1)).subscribe(stop);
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
        if (this.delayManager.isDelayed() || this.isFrozen()) {
            return false;
        }
        return true;
    }

    /**
     * Holds the actor where they stand for the given ticks, as a binding spell does. They may still act and
     * fight; only their feet are held.
     */
    public freeze(ticks: number): void {
        this.frozenUntil = this.tickQueue.currentTick + ticks;
    }

    public isFrozen(): boolean {
        return this.tickQueue.currentTick < this.frozenUntil;
    }

    /**
     * The tick the actor may move again after a freeze; the actor is frozen while the current tick is below it.
     */
    public get frozenUntilTick(): number {
        return this.frozenUntil;
    }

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
                    await this.tickQueue.requestTicks({ ticks: 1 });
                } catch {
                    return;
                }
            }
        };

        wander();
    }

    /**
     * Stops the random wandering; a background character's sheet says where it goes instead.
     */
    public haltRandomMovement(): void {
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
    }

    /**
     * Destroy this actor.
     *
     * This will stop the processing of its action queue.
     */
    protected destroy() {
        this.active = false;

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

        // The turn's movement is the interaction's to take: it checks reach, steps, and checks again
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
