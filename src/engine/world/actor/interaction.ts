import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import type { WorldItem } from '@engine/world/items/world-item';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { objectFootprint } from '@engine/world/map/object-footprint';
import { reachesEntity, reachesGroundItem, reachesObject } from '@engine/world/map/reach';
import { Position } from '@engine/world/position';
import { slowTicks } from '@engine/world/slow-ticks';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import type { Subscription } from 'rxjs';

/**
 * What an actor is walking to before acting on it.
 */
export type InteractionTarget =
    | { kind: 'object'; object: LandscapeObject; position: Position; size?: { x: number; y: number } }
    | { kind: 'item'; item: WorldItem }
    | { kind: 'actor'; actor: Actor }
    | { kind: 'position'; position: Position };

export interface InteractionRequest {
    target: InteractionTarget;
    /**
     * Runs once the actor is within reach of the target. A repeating interaction runs it every tick the actor
     * is within reach, until it returns `false`.
     */
    run: () => InteractionOutcome | Promise<InteractionOutcome>;
    /**
     * Whether the actor still has the target, asked every turn it is not delayed, before reach and before any
     * step (2004Scape's validateTarget): an NPC's leash from its spawn, which lets go of a target out of its range
     * whether or not it can get at it. False ends the interaction.
     */
    holds?: () => boolean;
    /**
     * Called when the target is gone (left the world, or the actor's level) or cannot be reached, after the
     * interaction has ended: a fight's end, so that the NPC goes back to what it was doing.
     */
    lost?: () => void;
    /**
     * How many tiles away still counts as reached. Defaults to one, adjacent.
     */
    distance?: number;
    /**
     * For an object: reached anywhere within this many tiles of its footprint, a wall or the object's own sides
     * notwithstanding, and walked towards until then (2004Scape's ap-ops with p_aprange: lava fished from beside it).
     * For an actor: reached within this many tiles of theirs with a line of sight, so over a counter but not through a
     * wall (a banker, spoken to across the booth).
     */
    approachRange?: number;
    /**
     * Decides reach instead of `distance`: melee wants orthogonal adjacency, ranged a line of sight.
     */
    reach?: (actor: Actor, target: InteractionTarget) => boolean;
    /**
     * Where to walk when the target is out of reach, in order of preference: the first tile a route reaches is
     * taken. Melee names the tiles beside the target, since a route to the target itself may end on a diagonal
     * or on the target's own tile. Without it the actor routes to the target.
     */
    approach?: (actor: Actor, target: InteractionTarget) => Position[];
    /**
     * How the actor goes after another actor. `route` finds a way, as a player's click does. `direct` steps
     * straight at the target one tile a tick and stops when something is in the way, which is how the game's
     * NPCs pursue and why a fence is a safe spot from them. `follow` walks naively onto the tile the target last
     * stepped from, every turn, as a player follows another (2004Scape's op3 and followX): it never reaches the
     * target and never gives up for being blocked. Defaults to `route`.
     */
    pursuit?: 'route' | 'direct' | 'follow';
    /**
     * Whether arriving delays the actor for a tick when they moved on the way, which is what lines an
     * action's animation up with the last step. Defaults to true; combat passes false.
     */
    arriveDelay?: boolean;
    /**
     * How many ticks the arrive delay lasts. Defaults to one: 2004Scape's engine uses scenery no sooner than the
     * tick after the player's last step. Two when the object's own script waits the arrive delay as well
     * (p_arrivedelay), as ladders and some staircases do.
     */
    arriveDelayTicks?: number;
    /**
     * Whether the interaction stays after acting, following the target and acting again every tick the actor
     * is within reach. Combat is the repeating interaction: the swing is decided each tick by the attack timer.
     * Defaults to false.
     */
    repeat?: boolean;
}

/**
 * What running an action's handlers leaves for the interaction to watch. A handler that works on over ticks returns
 * a promise, and a rejection in it (a delay ended because the actor was destroyed, as when a world shuts down) must
 * reach the interaction, which lets that go, rather than be left unhandled.
 */
export const settled = (results: unknown[]): Promise<void> | undefined => {
    const pending = results.filter((result): result is Promise<unknown> => result instanceof Promise);
    return pending.length ? Promise.all(pending).then(() => undefined) : undefined;
};

/**
 * What a handler returns: `false` ends a repeating interaction, anything else lets it carry on.
 */
export type InteractionOutcome = void | boolean;

type ActiveInteraction = InteractionRequest & {
    distance: number;
    arriveDelay: boolean;
    arriveDelayTicks: number;
    repeat: boolean;
    pursuit: 'route' | 'direct' | 'follow';
    /** Which NPC the target was as the interaction began: one that has become another is no longer who was meant. */
    targetId?: number;
};

/**
 * How far a route to an object may stray from the player, each way: rsmod's pathfinder, which 2004Scape's engine
 * routes with, searches a 128-tile square around the player, and the client a 104-tile scene. The Magic Guild's door
 * is 53 steps from the far side of its garden fence, 21 tiles out at the farthest.
 */
const OBJECT_SEARCH_RADIUS = 64;

const CARDINAL_STEPS: [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, 1],
    [0, -1],
];

/** A target for the log: what it is, and where. */
const nameOf = (target: InteractionTarget): string => {
    const at = target.kind === 'actor' ? target.actor.position : target.kind === 'item' ? target.item.position : target.position;
    const what =
        target.kind === 'actor'
            ? isPlayer(target.actor)
                ? `player ${target.actor.username}`
                : `NPC ${(target.actor as Npc).key}`
            : target.kind === 'object'
              ? `object ${target.object.objectId}`
              : target.kind;
    return `${what} at ${at?.x},${at?.y},${at?.level}`;
};

const npcIdOf = (target: InteractionTarget): number | undefined =>
    target.kind === 'actor' && isNpc(target.actor) ? target.actor.id : undefined;

/**
 * The actor's current interaction: the one thing they are walking to and will act on when they get there.
 *
 * An actor has at most one. Starting another replaces it, and anything the actor does on their own initiative
 * (see {@link Actor.interrupted$}) drops it. Every tick the interaction takes the actor's turn: it checks
 * whether the target is still there and whether the actor is within reach, and if not it plans the way from
 * where the target stands now and takes the turn's step; on arrival it faces the target, applies the arrive
 * delay if the actor moved this tick or last, and runs the action once the actor is free.
 *
 * This is the OSRS shape: an interaction is not a queued script but a per-actor slot processed each tick, and
 * the arrive delay is what makes the first swing of an axe land the tick after the player stops.
 *
 * @see {@link https://osrs-docs.com/docs/mechanics/delays/#arrive-delay}
 */
export class Interaction {
    private current: ActiveInteraction | null = null;
    private lastMovedTick: number = Number.NEGATIVE_INFINITY;
    private lastRunTick: number = Number.NEGATIVE_INFINITY;
    private reached: boolean = false;
    /**
     * Where a moving target stood when the route to it was planned; a move since means a new route.
     */
    private plannedFor: Position | null = null;
    /**
     * Whether the actor is being held facing another actor for the life of the interaction: from the click, on the way there and, where the
     * interaction is over with the action, until the turn after it. So the game does it (168 of 168 talks recorded let go a tick after the first
     * window, however long they went on; Lost City 377's engine, setFaceEntity). A look held any longer has the player reach for the next
     * object with their back to it, as the client holds the look over any turn to a tile.
     */
    private holdingFace: boolean = false;
    /** The tick in whose turn the look ends, once the action has run. */
    private lookEnds: number | null = null;
    private readonly subscriptions: Subscription[];

    constructor(private readonly actor: Actor) {
        this.subscriptions = [
            this.actor.walkingQueue.movementEvent.subscribe(() => {
                this.lastMovedTick = this.actor.tickQueue.currentTick;
            }),
            this.actor.interrupted$.subscribe(() => this.cancel()),
        ];
    }

    /**
     * Makes this the actor's interaction, replacing any other, and starts them walking towards it.
     */
    public start(request: InteractionRequest): void {
        slowTicks.time(
            this.actor,
            () => `setting out for ${nameOf(request.target)}`,
            () => this.setOut(request),
        );
    }

    private setOut(request: InteractionRequest): void {
        this.actor.wake();
        this.current = {
            distance: 1,
            arriveDelay: true,
            arriveDelayTicks: 1,
            repeat: false,
            pursuit: 'route',
            ...request,
            targetId: npcIdOf(request.target),
        };
        this.reached = false;
        this.plannedFor = null;
        this.lastRunTick = Number.NEGATIVE_INFINITY;
        this.holdFace(request.target);

        if (this.withinReach()) {
            // Already there: whatever walk was under way is abandoned
            this.actor.walkingQueue.clear();
            return;
        }

        this.walkTowards();
        if (request.target.kind !== 'actor' && !this.actor.walkingQueue.moving()) {
            // No route to something that does not move: say so at once rather than trying again for ten ticks
            this.giveUp();
        }
    }

    /**
     * Drops the current interaction, if any. The actor keeps walking wherever they were going.
     */
    public cancel(): void {
        this.current = null;
        this.reached = false;
        this.plannedFor = null;
        // What the action does itself, opening a window among it, cuts short nothing that is over with the next turn anyhow
        if (this.lookEnds === null) {
            this.releaseFace();
        }
    }

    public get active(): boolean {
        return this.current !== null;
    }

    /**
     * Whether the actor has taken a step on the given tick or since.
     */
    public movedSince(tick: number): boolean {
        return this.lastMovedTick >= tick;
    }

    /**
     * The actor's turn, movement included, in the game's order: within reach already, the actor acts and does
     * not move; otherwise it plans its way from where the target stands now, takes its step, and acts if that
     * step brought it within reach. Planning and moving in the same turn is what stops two actors squaring up
     * to each other from stepping past each other forever: whoever moves second sees the other's new tile.
     * Without an interaction the turn is only the walk the actor was already on.
     */
    public tick(): void {
        const { current } = this;
        slowTicks.time(
            this.actor,
            () => (current ? `on the way to or busy with ${nameOf(current.target)}` : 'walking'),
            () => this.takeTurn(),
        );
    }

    private takeTurn(): void {
        if (this.lookEnds !== null && this.actor.tickQueue.currentTick >= this.lookEnds) {
            this.releaseFace();
        }
        const current = this.current;
        if (!current) {
            this.actor.walkingQueue.process();
            return;
        }

        // A delayed actor neither walks on nor acts; the interaction waits for the delay to end
        if (this.actor.delayManager.isDelayed()) {
            this.actor.walkingQueue.process();
            return;
        }

        if (!this.targetPresent(current.target)) {
            this.cancel();
            current.lost?.();
            this.actor.walkingQueue.process();
            return;
        }
        // An NPC that has become another is let go of, and the actor stands still until they choose anew (Lost City 377's engine,
        // validateTarget). So in OSRS with shades and the Dagannoth lair's doors (4 of 4 by the weapon's rhythm, revision 227); its bosses of
        // 2018 and later have a change of their own that keeps the fight (the Maiden of Sugadinti, 57 of 57)
        if (current.targetId !== npcIdOf(current.target)) {
            this.cancel();
            current.lost?.();
            this.actor.walkingQueue.clear();
            this.actor.walkingQueue.resetDirections();
            return;
        }
        if (current.holds && !current.holds()) {
            this.cancel();
            this.actor.walkingQueue.process();
            return;
        }

        if (this.withinReach()) {
            // Already there: whatever walk was under way is abandoned, and the turn takes no step, so the last
            // step's direction must not be sent again
            this.actor.walkingQueue.clear();
            this.actor.walkingQueue.runsThisWalk = false;
            this.actor.walkingQueue.resetDirections();
            this.arrive(current);
            return;
        }

        // An NPC that steps off its target does nothing else that turn, though one that walks up acts as it arrives: 42 of 43 and 664 of
        // 1,092 first blows in OSRS's recordings, and Count Draynor on film (67aR5-_INcU, 28 November 2006, 1:16.2 and 1:16.8)
        const stepsOff = current.target.kind === 'actor' && current.pursuit === 'direct' && this.standsOn(current.target.actor);
        this.reached = false;
        this.keepWalking(current);
        this.stopIfHeld(current);
        this.actor.walkingQueue.process();
        if (this.current === current && !stepsOff && this.withinReach()) {
            this.arrive(current);
        }
    }

    /**
     * Within reach: the action runs, after the arrival delay when the actor has only just walked up.
     */
    private arrive(current: ActiveInteraction): void {
        const arriving = !this.reached;
        this.reached = true;
        if (!current.repeat) {
            this.current = null;
        }
        if (arriving) {
            this.turnTo(current.target);
        }

        const tick = this.actor.tickQueue.currentTick;
        const movedRecently = tick - this.lastMovedTick <= 1;
        if (arriving && current.arriveDelay && movedRecently) {
            // An actor destroyed during the delay (logging out, a world shutting down) never acts: its rejection is
            // the same plain string a destroyed script's is, and is let go the same way
            this.actor.delayManager.applyArriveDelay(current.arriveDelayTicks).then(
                () => this.run(current),
                error => {
                    this.endLook(current);
                    this.failed(error);
                },
            );
        } else {
            this.run(current);
        }
    }

    public destroy(): void {
        this.releaseFace();
        this.current = null;
        for (const subscription of this.subscriptions) {
            subscription.unsubscribe();
        }
    }

    private run(request: ActiveInteraction): void {
        if (request.repeat) {
            // The arrive delay resumes the handler at the start of a tick whose own pass would run it again
            const tick = this.actor.tickQueue.currentTick;
            if (this.current !== request || this.lastRunTick === tick) {
                return;
            }
            this.lastRunTick = tick;
        }
        this.endLook(request);

        // Another may have had it in the very tick this actor arrived, while they waited their arrive delay: one item, one taker
        if (request.target.kind === 'item' && request.target.item.removed) {
            request.lost?.();
            return;
        }

        try {
            const outcome = request.run();
            if (outcome instanceof Promise) {
                outcome.then(
                    result => this.finished(request, result),
                    error => this.failed(error),
                );
            } else {
                this.finished(request, outcome);
            }
        } catch (error) {
            this.failed(error);
        }
    }

    /**
     * A repeating handler ends its interaction by returning `false`, unless something else has replaced it.
     */
    private finished(request: ActiveInteraction, outcome: InteractionOutcome): void {
        if (outcome === false && this.current === request) {
            this.cancel();
        }
    }

    /**
     * A queue or a delay rejects with a plain string when the actor is destroyed or interrupted mid-action; that
     * is the actor logging out or moving on, not an error.
     */
    private failed(error: unknown): void {
        if (typeof error === 'string') {
            return;
        }
        logger.error('Error running interaction', error);
    }

    private withinReach(): boolean {
        const current = this.current;
        if (!current) {
            return false;
        }

        const { target, distance, reach } = current;
        if (reach) {
            return reach(this.actor, target);
        }
        if (target.kind === 'object') {
            if (current.approachRange !== undefined) {
                return (
                    this.actor.position.level === target.position.level &&
                    this.actor.position.withinInteractionDistance(target.object, current.approachRange)
                );
            }
            if (distance === 1) {
                return this.reachesObject(target.object, target.position.level);
            }
            return this.actor.position.withinInteractionDistance(target.object, distance);
        }

        if (target.kind === 'actor' && current.approachRange !== undefined) {
            return this.approaches(target.actor, this.actor.position, current.approachRange);
        }
        if (target.kind === 'item' && current.approachRange !== undefined) {
            return this.seesTile(target.item.position, this.actor.position, current.approachRange);
        }
        if (target.kind === 'item' && distance === 1) {
            return this.reachesItem(target.item);
        }
        if (target.kind === 'actor' && distance === 1) {
            return this.reachesActor(target.actor);
        }
        return this.actor.position.withinInteractionDistance(this.targetPosition(target), distance);
    }

    /**
     * Whether the actor stands where it can use another (talk to an NPC, trade a player): beside the other's footprint,
     * square on, with no wall between (`reachesEntity`, rsmod's shape -2).
     */
    private reachesActor(other: Actor): boolean {
        const { position, pathfinding } = this.actor;
        if (position.level !== other.position.level) {
            return false;
        }
        return reachesEntity((x, y) => pathfinding.tileFlags(x, y, position.level), position, this.actor.size, other.position, other.size);
    }

    /** Whether the actor stands where they take an item off the ground, or off the table it lies on. */
    private reachesItem({ position: at }: WorldItem): boolean {
        const { position, pathfinding, delayManager } = this.actor;
        if (position.level !== at.level) {
            return false;
        }
        const held = this.actor.isFrozen() || delayManager.holdsFeet();
        return reachesGroundItem((x, y) => pathfinding.tileFlags(x, y, position.level), position, at, held);
    }

    /** Whether another can be used from a tile across what does not block sight, or from right beside them. */
    private approaches(other: Actor, from: Position, range: number): boolean {
        if (from.level !== other.position.level) {
            return false;
        }
        const gap = (at: number, start: number): number => Math.max(start - at, at - (start + other.size - 1), 0);
        const distance = Math.max(gap(from.x, other.position.x), gap(from.y, other.position.y));
        return distance <= range && hasLineOfSight(from, other.position, this.actor.size, other.size, this.actor.instance);
    }

    /** Whether a tile lies within range of another, with nothing between that blocks sight. */
    private seesTile(tile: Position, from: Position, range: number): boolean {
        return (
            from.level === tile.level &&
            from.withinInteractionDistance(tile, range) &&
            hasLineOfSight(from, tile, 1, 1, this.actor.instance)
        );
    }

    /**
     * Keeps the actor heading for the target: a new route every tick a moving target has moved, a new route
     * when the old one has run out short, and giving up after a while when there is no way there at all.
     */
    private keepWalking(current: ActiveInteraction): void {
        const chasing = current.target.kind === 'actor';
        if (current.target.kind === 'actor' && current.pursuit === 'follow') {
            this.followStep(current.target.actor);
            return;
        }
        if (chasing && current.pursuit === 'direct') {
            // Straight at the target, every tick, for as long as the target is worth pursuing: whoever started
            // the pursuit decides when it ends, and standing blocked is not a reason
            this.walkTowards();
            return;
        }
        // A target that has moved is planned for again the tick it moved, wherever the actor is on its route: OSRS
        // capture (MOVEMENT.md §7, 97/138); 2004scape re-plans on the last leg only. A target that has not moved
        // would give the same route again, so it is not planned for again
        if (chasing && this.targetMovedSincePlanned(current.target)) {
            this.walkTowards();
        } else if (!this.actor.walkingQueue.moving()) {
            // The route ran out short of reach. Something that does not move has no better route; a moving target
            // is planned for again from where it stands now
            if (!chasing) {
                this.giveUp();
                return;
            }
            this.walkTowards();
        }

        // Out of reach with no route left and no step to take this turn: the game gives up on the spot, as near as
        // the actor could get (2004Scape's processInteraction)
        if (chasing && !this.actor.walkingQueue.moving()) {
            this.giveUp();
        }
    }

    /**
     * A player held where they stand who still has a way to go is told so, by what they clicked. A fight is kept: the line
     * comes once a tick, never "I can't reach that!". On film, a player held by the King Black Dragon clicks Attack twice (video
     * 7nY0kuIooZk, 14 September 2006, 3:23); OSRS repeats it every tick, 128 of 130, until the hold ends, and one within reach
     * by then strikes without another click (cap1857 t98 to t106). An item is given up: the line once, then "I can't reach
     * that!" (video BOtsghQGQEk, 21 December 2006, 5:43 and 5:47; OSRS says the line twice). Following ends with the line. An
     * NPC keeps its target until it can move again.
     */
    // UNVERIFIED (CW-52): scenery, and an NPC or a player clicked for anything but a fight, are answered as an item is: no
    // recording or film has one clicked while held. One of it would settle it.
    // UNVERIFIED (CW-53): once free, a player whose fight is still out of reach walks to it by themselves, as Lost City 377 has
    // it (p_aprange keeps the target). No recording shows one: a player free with their target still away, and no other click.
    private stopIfHeld(current: ActiveInteraction): void {
        const frozen = this.actor.isFrozen();
        if (!isPlayer(this.actor) || !this.actor.walkingQueue.moving() || (!frozen && !this.actor.delayManager.holdsFeet())) {
            return;
        }
        this.actor.walkingQueue.clear();
        if (frozen) {
            this.actor.sendMessage(this.actor.frozenLine);
        } else {
            // A stun's last tick, in which the hands are free and the feet are not
            this.actor.walkTrigger?.();
        }
        if (current.pursuit === 'follow') {
            this.cancel();
        } else if (!current.repeat) {
            this.giveUp();
        }
    }

    /**
     * The actor is held where they stand: what a player was on their way to is out of reach now, and they are told so and no
     * more (an item, in video BOtsghQGQEk, 21 December 2006, 5:42; Lost City 377's engine too, and OSRS without the word). A
     * fight is kept, and so is what they are already beside.
     */
    public hold(): void {
        const { current } = this;
        if (current && !current.repeat && isPlayer(this.actor) && !this.withinReach()) {
            this.giveUp();
        }
    }

    private targetMovedSincePlanned(target: InteractionTarget): boolean {
        if (target.kind !== 'actor') {
            return false;
        }
        return this.plannedFor === null || !this.plannedFor.equals(target.actor.position);
    }

    /**
     * Routes to the first of the tiles a way can be found to.
     */
    private walkToOneOf(tiles: Position[], searchRadius: number): boolean {
        for (const tile of tiles) {
            this.actor.walkingQueue.clear();
            this.actor.pathfinding.walkTo(tile, { pathingSearchRadius: searchRadius });
            if (this.actor.walkingQueue.moving()) {
                return true;
            }
        }
        return false;
    }

    private giveUp(): void {
        const { current } = this;
        this.cancel();
        current?.lost?.();
        if (isPlayer(this.actor)) {
            this.actor.sendMessage("I can't reach that!");
        }
    }

    private walkTowards(): void {
        const current = this.current;
        if (!current) {
            return;
        }

        const { target } = current;
        const destination = this.targetPosition(target);
        if (destination.level !== this.actor.position.level) {
            this.cancel();
            return;
        }

        const distance = Math.floor(this.actor.position.distanceBetween(destination));
        const searchRadius = Math.max(16, distance + 2);

        if (target.kind === 'actor') {
            this.plannedFor = destination.copy();
            if (current.pursuit === 'direct') {
                this.stepTowards(target.actor);
                return;
            }
            if (this.walkToOneOf(current.approach?.(this.actor, target) ?? [], searchRadius)) {
                return;
            }
            this.actor.walkingQueue.clear();
            if (current.approachRange !== undefined) {
                const { level } = this.actor.position;
                const range = current.approachRange;
                const near = (x: number, y: number): boolean => this.approaches(target.actor, new Position(x, y, level), range);
                if (this.actor.pathfinding.walkToReach(near, searchRadius)) {
                    return;
                }
            } else if (current.distance === 1 && !current.reach) {
                // To the nearest tile it is used from, beside it and square on, as the game routes to an entity
                const other = target.actor;
                const level = this.actor.position.level;
                const reached = (x: number, y: number): boolean =>
                    reachesEntity(
                        (fx, fy) => this.actor.pathfinding.tileFlags(fx, fy, level),
                        { x, y },
                        this.actor.size,
                        other.position,
                        other.size,
                    );
                if (this.actor.pathfinding.walkToReach(reached, searchRadius)) {
                    return;
                }
            }
            this.actor.pathfinding.walkTo(destination, { pathingSearchRadius: searchRadius, ignoreDestination: true });
            if (!this.actor.walkingQueue.moving()) {
                // No way to them: as near to them as the actor can get
                const size = isNpc(target.actor) ? (target.actor as Npc).size : 1;
                this.actor.pathfinding.walkToReach(() => false, searchRadius, {
                    x: destination.x,
                    y: destination.y,
                    width: size,
                    length: size,
                });
            }
            return;
        }

        this.actor.walkingQueue.clear();
        if (target.kind === 'item' && current.approachRange !== undefined) {
            const { level } = this.actor.position;
            const range = current.approachRange;
            this.actor.pathfinding.walkToReach(
                (x, y) => this.seesTile(destination, new Position(x, y, level), range),
                searchRadius,
                // Out of sight from everywhere: as near to it as the actor can get, and "I can't reach that!" there
                { x: destination.x, y: destination.y, width: 1, length: 1 },
            );
            return;
        }
        if (target.kind === 'object' && current.approachRange !== undefined) {
            // To the nearest tile within the range, as the game walks a player towards an ap-op's target
            const range = current.approachRange;
            const at = (x: number, y: number) => new Position(x, y, target.position.level);
            this.actor.pathfinding.walkToReach(
                (x, y) => at(x, y).withinInteractionDistance(target.object, range),
                Math.max(OBJECT_SEARCH_RADIUS, searchRadius),
            );
            return;
        }
        if (target.kind === 'object' && current.distance === 1) {
            // To the nearest tile the object is used from, as the game routes a click on it
            const { object } = target;
            const { level } = target.position;
            const footprint = objectFootprint(object);
            this.actor.pathfinding.walkToReach(
                (x, y) => reachesObject((fromX, fromY) => this.actor.pathfinding.tileFlags(fromX, fromY, level), { x, y }, object),
                Math.max(OBJECT_SEARCH_RADIUS, searchRadius),
                // Out of reach altogether: as near to it as the actor can get, and "I can't reach that!" there
                { x: footprint.x, y: footprint.y, width: footprint.width, length: footprint.height },
            );
            return;
        }
        if (target.kind === 'item' && current.distance === 1) {
            // Onto its tile; to the nearest one beside it where it lies on a table
            const { x, y } = destination;
            this.actor.pathfinding.walkToReach((toX, toY) => toX === x && toY === y, searchRadius, { x, y, width: 1, length: 1 });
            return;
        }
        this.actor.pathfinding.walkTo(destination, { pathingSearchRadius: searchRadius });
    }

    /**
     * Whether the actor stands where the object is used from. `level` is the level the object was used on, not its
     * own: a loc on a bridge tile is stored a level above the one it stands and collides on, as the map stores
     * bridges.
     */
    private reachesObject(object: LandscapeObject, level: number): boolean {
        const { position, pathfinding } = this.actor;
        if (position.level !== level) {
            return false;
        }
        return reachesObject((x, y) => pathfinding.tileFlags(x, y, level), position, object);
    }

    /** Whether the actor's footprint, from a tile, lies on any of another's. */
    private standsOn(other: Actor, from: Position = this.actor.position): boolean {
        const { x, y } = other.position;
        return (
            from.x <= x + other.size - 1 &&
            x <= from.x + this.actor.size - 1 &&
            from.y <= y + other.size - 1 &&
            y <= from.y + this.actor.size - 1
        );
    }

    /**
     * One tile straight at the target: the diagonal when both axes differ, else along whichever axis does, never
     * onto the target, and only where the step may be taken. Beside the target on a diagonal, the actor squares up
     * to an orthogonal tile instead. Footprints count, as the game counts them: a big NPC goes for the target's
     * nearest side and never steps on top of it.
     */
    private stepTowards(target: Actor): void {
        const from = this.actor.position;
        const to = target.position;
        const size = this.actor.size;
        const targetSize = target.size;
        // Which way the target's footprint lies from the actor's, on each axis: none where they overlap on it
        const side = (start: number, length: number, otherStart: number, otherLength: number): number =>
            otherStart > start + length - 1 ? 1 : otherStart + otherLength - 1 < start ? -1 : 0;
        const dx = side(from.x, size, to.x, targetSize);
        const dy = side(from.y, size, to.y, targetSize);
        const gapX = dx > 0 ? to.x - (from.x + size - 1) : dx < 0 ? from.x - (to.x + targetSize - 1) : 0;
        const gapY = dy > 0 ? to.y - (from.y + size - 1) : dy < 0 ? from.y - (to.y + targetSize - 1) : 0;
        const besideOnDiagonal = gapX === 1 && gapY === 1;

        const steps: [number, number][] = [];
        if (dx === 0 && dy === 0) {
            // On the target: any way off it
            const [offX, offY] = CARDINAL_STEPS[Math.floor(random() * CARDINAL_STEPS.length)];
            steps.push([offX, offY]);
        }
        if (dx !== 0 && dy !== 0 && !besideOnDiagonal) {
            steps.push([dx, dy]);
        }
        if (dx !== 0) {
            steps.push([dx, 0]);
        }
        if (dy !== 0) {
            steps.push([0, dy]);
        }

        this.actor.walkingQueue.clear();
        for (const [stepX, stepY] of steps) {
            const step = new Position(from.x + stepX, from.y + stepY, from.level);
            if ((this.standsOn(target, step) && !this.standsOn(target)) || !this.actor.pathfinding.canStep(from, step)) {
                continue;
            }
            this.actor.walkingQueue.valid = true;
            this.actor.walkingQueue.add(step.x, step.y);
            return;
        }
    }

    /**
     * Walks a step (two when running) towards the tile the leader last stepped from, or the tile west of them when
     * they have not stepped since they appeared, as 2004Scape's engine sets lastStepX. Each step is the game's naive
     * one: straight at the tile, or along one axis when that is blocked, or no step at all.
     */
    private followStep(leader: Actor): void {
        const to = leader.lastMovementPosition ?? new Position(leader.position.x - 1, leader.position.y, leader.position.level);
        this.actor.walkingQueue.clear();
        const steps = this.actor.walkingQueue.runs() ? 2 : 1;
        let from = this.actor.position;
        for (let i = 0; i < steps; i++) {
            const step = this.actor.pathfinding.naiveStep(from, to);
            if (!step) {
                return;
            }
            this.actor.walkingQueue.valid = true;
            this.actor.walkingQueue.add(step.x, step.y);
            from = step;
        }
    }

    /** Holds the actor's look on the one they are going for, through steps and time; on the way to anything else they look at nobody. */
    private holdFace(target: InteractionTarget): void {
        this.lookEnds = null;
        this.holdingFace = target.kind === 'actor';
        if (target.kind === 'actor') {
            this.actor.face(target.actor, false, false, false);
        } else {
            this.actor.clearFaceActor();
        }
    }

    /** The action runs, and is all there is to the interaction: the look ends with the next turn, unless another holds one by then. */
    private endLook({ repeat }: ActiveInteraction): void {
        if (!repeat && this.current === null && this.holdingFace) {
            this.lookEnds = this.actor.tickQueue.currentTick + 1;
        }
    }

    private releaseFace(): void {
        this.lookEnds = null;
        if (this.holdingFace) {
            this.holdingFace = false;
            this.actor.clearFaceActor();
        }
    }

    /** Turns the actor to what they have come to; another actor they are looking at already. */
    private turnTo(target: InteractionTarget): void {
        if (target.kind === 'actor') {
            return;
        }

        if (target.kind === 'object') {
            const size = target.size ?? { x: 1, y: 1 };
            const centre = target.position.copy();
            centre.x += Math.floor(size.x / 2);
            centre.y += Math.floor(size.y / 2);
            this.actor.face(centre);
            return;
        }

        this.actor.face(this.targetPosition(target));
    }

    private targetPosition(target: InteractionTarget): Position {
        switch (target.kind) {
            case 'object':
                return target.position;
            case 'item':
                return target.item.position;
            case 'actor':
                return target.actor.position;
            case 'position':
                return target.position;
        }
    }

    private targetPresent(target: InteractionTarget): boolean {
        switch (target.kind) {
            case 'object':
                return activeWorld.findObjectAtLocation(this.actor, target.object.objectId, target.position).object !== null;
            case 'item':
                return !target.item.removed;
            case 'actor':
                // A player who has logged out is gone, as 2004Scape's isValid drops one that is logging out
                return (
                    !!target.actor.position &&
                    target.actor.position.level === this.actor.position.level &&
                    (!isNpc(target.actor) || target.actor.exists) &&
                    (!isPlayer(target.actor) || target.actor.inWorld)
                );
            case 'position':
                return true;
        }
    }
}
