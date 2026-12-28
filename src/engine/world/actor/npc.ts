import type { CacheRef } from '@engine/config/cache-refs';
import { findNpc, npcDefinition } from '@engine/config/config-handler';
import type { BlockWalk, NpcDetails } from '@engine/config/npc-config';
import { NpcSpawn } from '@engine/config/npc-spawn-config';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { directionData } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import { type MoveRestrict, passesOthers } from '@engine/world/map/move-restrict';
import { BLOCKS_PLAYERS, OCCUPIED_BY_ACTOR } from '@engine/world/map/occupancy';
import type { Position } from '@engine/world/position';
import { v4 } from 'uuid';
import { Actor } from './actor';
import type { SkillName } from './skills';

/**
 * Represents a non-player character within the game world.
 */
/** 2004Scape's wanderMode: a one-in-eight chance a tick of setting off somewhere new. */
const WANDER_CHANCE = 1 / 8;

/** How often an NPC that is to wander off at once looks for a way that is open. */
const WAYS_TRIED = 20;

/** An NPC that has gone this many wandering ticks without a step, off its spawn, is put back on it (2004Scape). */
export const WANDER_HOME_TICKS = 500;

/** What an NPC's config says of how it moves. */
interface MovementFacts {
    id: number;
    size: number;
    blockWalk: BlockWalk;
    moveRestrict: MoveRestrict;
}

/** How many tiles across an NPC stands, as its config (or else its cache definition) has it: one for most. */
export const npcSizeOf = (details: NpcDetails | null, id: number): number =>
    details?.rendering?.boundary || npcDefinition(id)?.rendering?.boundary || 1;

/**
 * How near a player must be, in tiles each way, for a wandering NPC to bother: one nobody can see stands still, which saves the world
 * the walk. A client shows sixteen; the rest is for one who comes near to find them spread already. Its ticks without a step still count
 * towards going home.
 */
const WANDER_WITNESS_DISTANCE = 24;

/** How near a player must stay for an NPC to go on minding them: beside it, or anywhere in its sight. */
export type MindingReach = 'beside' | 'any';
/** Beyond this nobody sees either of the two any more. */
const OUT_OF_SIGHT = 15;

export class Npc extends Actor {
    public readonly uuid: string;
    public options: string[];
    private _initialPosition: Position;
    public key: string;
    public varbitId: number = -1;
    public settingId: number = -1;
    public childrenIds?: number[];
    public parent?: Npc;
    public id: number;
    /**
     * The movement animations from the cache definition. Combat animations are content: they are read from the
     * server config by whatever makes the NPC fight.
     */
    public animations: {
        walk?: number;
        turnAround?: number;
        turnLeft?: number;
        turnRight?: number;
        stand?: number;
    };

    private _name: string;
    private _combatLevel: number;
    private _movementRadius: number = 0;
    private _exists: boolean = true;
    private npcSpawn: NpcSpawn;
    /**
     * The id the NPC was spawned as. A transform or `changeType` changes `id`; a respawn brings back the original.
     */
    private readonly spawnedAsId: number;
    private _initialized: boolean = false;

    public constructor(npcDetails: NpcDetails | number, npcSpawn: NpcSpawn, instance: WorldInstance | null = null) {
        super('npc');

        this.key = npcSpawn.npcKey;
        this.uuid = v4();
        this.position = npcSpawn.spawnPosition.clone();
        this._initialPosition = this.position.clone();
        this.npcSpawn = npcSpawn;

        if (instance) {
            this.instance = instance;
        }

        if (npcSpawn.movementRadius) {
            this._movementRadius = npcSpawn.movementRadius;
        }

        if (npcSpawn.faceDirection) {
            this.faceDirection = directionData[npcSpawn.faceDirection].index;
        }

        this.applyDetails(npcDetails);
        this.spawnedAsId = this.id;
    }

    /**
     * Takes on what a definition says: the server config's id, level, options and skills, then the cache's name,
     * options and movement animations.
     */
    private applyDetails(npcDetails: NpcDetails | number): void {
        if (typeof npcDetails === 'number') {
            this.id = npcDetails;
        } else {
            this.id = npcDetails.gameId;
            this._combatLevel = npcDetails.combatLevel;
            this.options = npcDetails.options || [];

            if (npcDetails.skills) {
                const skillNames = Object.keys(npcDetails.skills);
                skillNames.forEach(skillName => this.skills.setLevel(skillName as SkillName, npcDetails.skills?.[skillName] ?? 1));
            }
        }

        const cacheDetails = npcDefinition(this.id);
        if (cacheDetails) {
            // NPC not registered on the server, but exists in the game cache - use that for our info and assume it's
            // Not a combatant NPC since we have no useful combat information for it.

            this._name = cacheDetails.name || '';
            this._combatLevel = cacheDetails.combatLevel;
            this.options = cacheDetails.options || [];
            this.varbitId = cacheDetails.varbitId;
            this.settingId = cacheDetails.settingId;
            this.childrenIds = cacheDetails.childrenIds;
            this.animations = {
                walk: cacheDetails.animations?.walk || undefined,
                turnAround: cacheDetails.animations?.turnAround || undefined,
                turnLeft: cacheDetails.animations?.turnLeft || undefined,
                turnRight: cacheDetails.animations?.turnRight || undefined,
                stand: cacheDetails.animations?.stand || undefined,
            };
        } else {
            this._name = 'Unknown';
            this.animations = {};
        }
    }

    /**
     * Becomes another NPC altogether, as the game's `npc_changetype` does: its key, and with it the config every
     * plugin reads (combat, options, drops), its look, level and skills, at full hitpoints. Where it stands, its
     * instance and its spawn stay. Content then tells whoever needs to know; the combat library's `turnOn` does it
     * for a fight. `transformInto` changes the look alone.
     */
    public changeType(npcKey: string): void {
        const npcDetails = findNpc(npcKey);
        this.key = npcDetails.key ?? npcKey;
        // The skills too are the new NPC's alone: nothing the old one had outlives the change
        this.skills.reset();
        this.applyDetails(npcDetails);
        this.updateFlags.appearanceUpdateRequired = true;
    }

    public async init(): Promise<void> {
        super.init();

        activeWorld.chunkManager.getChunkForWorldPosition(this.position).addNpc(this);

        if (this.movementRadius > 0) {
            this.initiateRandomMovement();
        }

        await this.actionPipeline.call('npc_init', { npc: this });

        this._initialized = true;
    }

    /** Whom the NPC minds ({@link minds}), and by which of its looks: none as long as it has still to turn to them. */
    private minded: { player: Player; reach: MindingReach; look: number | null } | null = null;

    /**
     * Has the NPC mind a player: turn to them in its own next turn and stand still, till they are gone or no longer near. It is what
     * the game does with every line an NPC says (Lost City 377's ~chatnpc: `npc_setmode(playerfaceclose)`, and `playerface` for
     * `any`), and recorded so: turned a tick after a line said in the player's turn, in the same tick after one clicked on to; let go
     * the tick after the player is more than a tile away, never by time or by the box that closes; and of two players the last one
     * spoken to is minded. An NPC busy with an interaction of its own (a fight, a walk to someone) goes on with that.
     *
     * Only its wandering stops. A script that turns it ({@link face}) or sends it somewhere ({@link walkTo}, an interaction) ends it,
     * though the player stays beside the NPC, until the NPC's next line.
     */
    public minds(player: Player, reach: MindingReach = 'beside'): void {
        if (this.interaction.active) {
            return;
        }
        this.wake();
        this.minded = { player, reach, look: this.minded?.player === player && this.looksAtMinded() ? this.looks : null };
    }

    /** Whether it minds a player it speaks to, and so keeps still: what it does of itself, it leaves for as long. */
    public get mindsSomebody(): boolean {
        return this.minded !== null;
    }

    /** Whether it still looks at whom it minds of its own accord: no script has turned it since. */
    private looksAtMinded(): boolean {
        const { minded } = this;
        return !!minded && minded.look === this.looks && this.metadata.faceActor === minded.player;
    }

    /** The NPC's turn as far as whom it minds goes: before its wandering, which waits for as long. */
    private mind(): void {
        const { minded } = this;
        if (!minded) {
            return;
        }
        const { player, reach, look } = minded;
        if (this.interaction.active) {
            this.mindsNobody();
            return;
        }
        // One in the player's own instance is with them wherever they are; any other only in the same copy of the place
        const together = this.instance === player.instance || this.instance === player.personalInstance;
        const near = player.inWorld && together && player.position.level === this.position.level;
        if (near && look === null) {
            // Over a counter this look is all there is: the distance ends it in the next turn
            super.face(player, false, false, false);
            minded.look = this.looks;
            return;
        }
        if (!near || this.tilesTo(player.position) > (reach === 'any' ? OUT_OF_SIGHT : 1)) {
            this.mindsNobody();
        }
    }

    /** Lets go of whom it minds, and looks at them no longer unless a script has it do so. */
    private mindsNobody(): void {
        if (this.looksAtMinded()) {
            this.clearFaceActor();
        }
        this.minded = null;
    }

    public face(face: Position | Actor | null, clearWalkingQueue?: boolean, autoClear?: boolean, clearedByWalking?: boolean): void {
        this.mindsNobody();
        super.face(face, clearWalkingQueue, autoClear, clearedByWalking);
    }

    public walkTo(target: Actor | Position): boolean {
        const goes = super.walkTo(target);
        // Where there is no way it stays, and goes on minding
        if (goes && this.walkingQueue.moving()) {
            this.mindsNobody();
        }
        return goes;
    }

    /** Tiles from the nearest tile the NPC stands on: none on its own, one beside it, diagonally too. */
    private tilesTo({ x, y }: Position): number {
        const { size, position } = this;
        const from = (low: number, at: number): number => Math.max(low - at, at - (low + size - 1), 0);
        return Math.max(from(position.x, x), from(position.y, y));
    }

    /** Where the NPC is wandering to, kept until it gets there or picks another (2004Scape's waypoint). */
    private wanderTo: Position | null = null;
    /** Wandering ticks without a step (2004Scape's wanderCounter), and where the NPC stood on the last one. */
    private wanderIdleTicks = 0;
    private wanderLastAt: Position | null = null;

    /**
     * Whether a script placed the NPC or content has claimed it ({@link NpcSpawn.scripted}).
     */
    public get scripted(): boolean {
        return this.npcSpawn.scripted;
    }

    /**
     * Whether the NPC may skip its turn while no player is near (World.worldTick): one of the map's own NPCs, in the
     * open world (the global instance), doing nothing but wander of its own accord. Anything else keeps its turn wherever it is: a
     * scripted NPC (a cast member, a cutscene's actor, one a script placed), one in a private instance, one in a fight
     * or a conversation, one delayed, or one with any other work queued (dying, a respawn, a script waiting on a
     * tick).
     */
    /** Whether the NPC skipped its last turn (World.worldTick), and nothing has woken it since. */
    public paused = false;

    public wake(): void {
        this.paused = false;
    }

    public get mayPause(): boolean {
        return (
            !this.scripted &&
            !this.sent &&
            this.instanceId === activeWorld.globalInstance.instanceId &&
            !this.interaction.active &&
            !this.minded &&
            !this.delayManager.isDelayed() &&
            this.tickQueue.onlyPausable
        );
    }

    /** Claims the NPC for content, as a dynamic quest does its cast: it stays where it is put from now on. */
    public markScripted(): void {
        this.npcSpawn.scripted = true;
    }

    /**
     * Goes back to what the NPC does when nothing else is on: wandering within its radius, or, for one of the game's
     * own NPCs with no radius left off its spawn by a fight, walking back to it, as 2004Scape's wanderMode rolls a
     * radius of nought (its spawn). A scripted NPC with no radius stays where it is.
     */
    public resumeWandering(): void {
        if (this.movementRadius > 0 || (!this.scripted && !this.position.equals(this.initialPosition))) {
            this.initiateRandomMovement();
        }
    }

    /** Makes where it stands its home, and has it wander within so many tiles of there. */
    public strollFromHere(radius: number): void {
        this._initialPosition = this.position.clone();
        this._movementRadius = radius;
        this.initiateRandomMovement();
    }

    /** A random tile within the wander radius of the spawn; none when that is where it stands. */
    private somewhereToWander(): Position | null {
        const range = this.movementRadius;
        const x = this.initialPosition.x + Math.round(random() * range * 2 - range);
        const y = this.initialPosition.y + Math.round(random() * range * 2 - range);
        return x !== this.position.x || y !== this.position.y ? this.initialPosition.copy().setX(x).setY(y) : null;
    }

    /** Whether it has been told to go off, and has not taken its first step: until then it does not think better of it. */
    private setsOff = false;

    /** Has it wander off in its next turn, any way that is open, and not when the chance comes: one that is let out, or flees. */
    public wanderOff(): void {
        for (let tries = 0; tries < WAYS_TRIED; tries++) {
            this.wanderTo = this.somewhereToWander();
            if (this.wanderTo && this.pathfinding.naiveStep(this.position, this.wanderTo)) {
                this.setsOff = true;
                return;
            }
        }
    }

    /** Whether a script has sent it where it is wandering to: it goes there seen or not. */
    private sent = false;

    /**
     * Has it wander over to a tile, however far from its home: the game's `npc_walk` on one that goes its own ways. It goes as it
     * wanders, straight on and held where something is in the way, and may think better of it, so whoever wants it there says so again.
     */
    public wanderTowards(tile: Position): void {
        this.wanderTo = tile.copy();
        this.sent = true;
        this.initiateRandomMovement();
    }

    /**
     * Whether it takes its steps: with a player near enough to see them, to spare the map's thousands the rest. In an instance always, where
     * there are few, and one that stood still would be in the others' way: Pest Control's brawlers shut the portals nobody was at.
     */
    private get wandersNow(): boolean {
        const { instanceId } = this.instance;
        return (
            this.sent ||
            instanceId !== activeWorld.globalInstance.instanceId ||
            activeWorld.findNearbyPlayers(this.position, WANDER_WITNESS_DISTANCE * 2 + 1, instanceId).length !== 0
        );
    }

    /**
     * A wandering tick, as 2004Scape's wanderMode has it: a one-in-eight chance, even mid-walk, of setting off for a
     * random tile within the wander radius of the spawn (not of where the NPC stands), then a naive step towards
     * where it is going, held where something is in the way. An NPC that has gone 500 such ticks without a step,
     * somewhere other than its spawn, is put back on it.
     */
    public moveSomewhere(): void {
        if (this.interaction.active || this.minded) {
            // Busy with something (a fight, a conversation): not wandering, and not idle either, as 2004Scape's
            // aiMode resets the wander counter every tick
            this.wanderIdleTicks = 0;
            this.wanderLastAt = null;
            return;
        }
        if (!this.canMove()) {
            return;
        }
        if (this.movementRadius === 0 && this.position.equals(this.initialPosition)) {
            // Home, with nowhere to wander: nothing more to do until something moves it again
            this.wanderTo = null;
            this.haltRandomMovement();
            return;
        }
        if (!this.wanderLastAt || !this.position.equals(this.wanderLastAt)) {
            this.wanderIdleTicks = 0;
            this.wanderLastAt = this.position.copy();
        }

        if (this.wandersNow) {
            if (!this.setsOff && random() < WANDER_CHANCE) {
                this.wanderTo = this.somewhereToWander();
                this.sent = false;
            }
            const step = this.wanderTo ? this.pathfinding.naiveStep(this.position, this.wanderTo) : null;
            // If its way is shut after all it chooses anew, when the chance comes
            this.setsOff = false;
            if (step) {
                this.walkingQueue.clear();
                this.walkingQueue.valid = true;
                this.walkingQueue.add(step.x, step.y);
            } else if (this.wanderTo?.equals(this.position)) {
                this.wanderTo = null;
                this.sent = false;
            }
        }

        if (this.wanderIdleTicks++ >= WANDER_HOME_TICKS) {
            this.wanderIdleTicks = 0;
            if (!this.position.equals(this.initialPosition)) {
                this.wanderTo = null;
                this.walkingQueue.clear();
                this.teleport(this.initialPosition.copy());
            }
        }
    }

    /**
     * Removes the NPC from the world. With `respawn`, an NPC whose spawn allows it comes back after its respawn time,
     * as the NPC it was spawned as and in the same instance.
     */
    public kill(respawn: boolean = true): void {
        this.destroy();

        activeWorld.chunkManager.getChunkForWorldPosition(this.position).removeNpc(this);
        activeWorld.deregisterNpc(this);

        if (respawn && this.npcSpawn.respawns) {
            const npcDetails = findNpc(this.spawnedAsId);
            activeWorld.scheduleNpcRespawn(new Npc(npcDetails, this.npcSpawn, this._instance));
        }
    }

    /**
     * Takes the NPC out of the world for good, whatever its spawn says about respawning: how a quest removes the
     * NPCs it spawned once it no longer needs them.
     */
    public despawn(): void {
        this.kill(false);
    }

    /**
     * Whether this NPC comes back after it dies.
     */
    public get respawns(): boolean {
        return this.npcSpawn.respawns;
    }

    public async tick(): Promise<void> {
        this.mind();
        await super.tick();

        return new Promise<void>(resolve => {
            resolve();
        });
    }

    public async reset(): Promise<void> {
        return new Promise<void>(resolve => {
            this.updateFlags.reset();
            // The jump has been sent: from the next tick the NPC moves as usual again.
            if (this.metadata.teleporting) {
                this.metadata.teleporting = undefined;
            }
            resolve();
        });
    }

    /**
     * Gives the NPC a new home, and moves it there at once: where it wanders from (within `movementRadius`) and where
     * it comes back after it dies. Players who could see it lose it, and those near the new home see it appear.
     */
    public rehome(home: Position, movementRadius: number = this._movementRadius): void {
        const { npcKey, faceDirection, respawns } = this.npcSpawn;
        const original = this.original;
        const scripted = this.npcSpawn.scripted;
        this.npcSpawn = new NpcSpawn(npcKey, home.clone(), movementRadius, faceDirection, respawns);
        this.npcSpawn.original = original;
        this.npcSpawn.scripted = scripted;
        this._initialPosition = home.clone();
        this._movementRadius = movementRadius;

        this.teleport(home.clone());
    }

    /** Moves the NPC there at once, on the map's chunks too: they would keep it where it was, and dead, for good. */
    public teleport(newPosition: Position): void {
        const chunks = activeWorld.chunkManager;
        const from = chunks.getChunkForWorldPosition(this.position);
        super.teleport(newPosition);
        const to = chunks.getChunkForWorldPosition(this.position);
        if (from !== to && this.inWorld) {
            from.removeNpc(this);
            to.addNpc(this);
        }
    }

    /**
     * Has every client see it as another NPC, come in the coming tick to where this one was: with nothing left of a movement it was
     * in, which a client keeps even through a change of form ({@link transformInto}) and leaves for none that counts for less. To the
     * server it stays who it is, with its wounds, whoever gave them, and its respawn.
     */
    public comesAnew(): void {
        if (!activeWorld.renumberNpc(this)) {
            return;
        }
        // To a client one goes and one comes, as when it is moved
        this.metadata.teleporting = true;
        this.faceAgain();
        for (const actor of [...activeWorld.playerList, ...activeWorld.npcList]) {
            if (actor?.metadata.faceActor === this) {
                actor.faceAgain();
            }
        }
    }

    /**
     * Forces the Npc to speak the given message to the open world.
     * @param message The message for the Npc to say.
     */
    public say(message: string): void {
        this.updateFlags.addChatMessage({ message });
    }

    public overhead(text: string): void {
        this.say(text);
    }

    /**
     * Whether or not the Npc can currently move.
     */
    public canMove(): boolean {
        if (!super.canMove()) {
            return false;
        }
        return this.updateFlags.faceActor === null && this.updateFlags.animation === null;
    }

    /**
     * Plays a sound at the Npc's location for all nearby players.
     * @param sound The sound effect: the 435's by number, a mod's by key.
     * @param plays How many times it plays back to back: once by default.
     */
    public playSound(sound: CacheRef, plays: number = 1): void {
        activeWorld.playLocationSound(this.position, this.instance.instanceId, sound, plays);
    }

    /**
     * Transforms the Npc visually into a different Npc.
     * @param npcKey The unique string key of the Npc to transform into.
     */
    public transformInto(npcKey: string): void {
        const npcDetails = findNpc(npcKey);
        this.id = npcDetails.gameId;
        this.updateFlags.appearanceUpdateRequired = true;
    }

    /**
     * Transforms the Npc visually into a different Npc.
     * @param id The id of the Npc to transform into.
     */
    public setNewId(id: number): void {
        this.id = id;
        this.updateFlags.appearanceUpdateRequired = true;
    }

    public equals(other: Npc): boolean {
        if (!other) {
            return false;
        }

        return other.id === this.id && other.uuid === this.uuid;
    }

    /** Where the game first spawned the NPC and how far it wandered there, whatever homes it has had since. */
    public get original(): { position: Position; movementRadius: number } {
        return this.npcSpawn.original ?? { position: this.npcSpawn.spawnPosition, movementRadius: this.npcSpawn.movementRadius };
    }

    /** Where the NPC was spawned, or its home since `rehome`: it wanders around this. */
    public get initialPosition(): Position {
        return this._initialPosition;
    }

    public get name(): string {
        return this._name;
    }

    public get combatLevel(): number {
        return this._combatLevel;
    }

    public get movementRadius(): number {
        return this._movementRadius;
    }

    /** Lets the NPC wander this far from its home from now on, until it dies: it comes back as it was spawned. */
    public set movementRadius(radius: number) {
        this._movementRadius = radius;
    }

    /**
     * The NPC's size, blockwalk and moverestrict, read from its config once per id rather than on every step: what it is changes
     * them (a transform), so they are read again when its id does.
     */
    private movementFacts: MovementFacts | null = null;

    private get facts(): MovementFacts {
        if (this.movementFacts !== null && this.movementFacts.id === this.id) {
            return this.movementFacts;
        }
        let details: NpcDetails | null = null;
        try {
            details = findNpc(this.key) ?? null;
        } catch {
            details = null;
        }
        this.movementFacts = {
            id: this.id,
            size: npcSizeOf(details, this.id),
            blockWalk: details?.blockWalk ?? 'npc',
            moveRestrict: details?.moveRestrict ?? 'normal',
        };
        return this.movementFacts;
    }

    /** How many tiles across the NPC stands, as its config (or else its cache definition) has it: one for most. */
    public get size(): number {
        return this.facts.size;
    }

    /** How the NPC takes part in what stands on tiles ({@link BlockWalk}): as its config says, `npc` by default. */
    public get blockWalk(): BlockWalk {
        return this.facts.blockWalk;
    }

    /** Where the NPC walks ({@link MoveRestrict}): as its config says, `normal` by default. */
    public get moveRestrict(): MoveRestrict {
        return this.facts.moveRestrict;
    }

    /** An NPC does not step onto a tile another NPC or a player stands on, unless it takes no part, or swims or flies past. */
    public get stoppedByFlags(): number {
        return this.blockWalk === 'none' || passesOthers(this.moveRestrict) ? 0 : OCCUPIED_BY_ACTOR;
    }

    protected get occupancyFlags(): number {
        switch (this.blockWalk) {
            case 'none':
                return 0;
            case 'all':
                return OCCUPIED_BY_ACTOR | BLOCKS_PLAYERS;
            default:
                return OCCUPIED_BY_ACTOR;
        }
    }

    public get exists(): boolean {
        return this._exists;
    }

    public set exists(value: boolean) {
        this._exists = value;
    }

    public get initialized(): boolean {
        return this._initialized;
    }

    public get instanceId(): string | null {
        return this.instance?.instanceId ?? null;
    }

    /** Content's own say over who sees the NPC, for one who stands here to some and elsewhere to others: everybody, unless it is set. */
    public seenBy: ((player: Player) => boolean) | null = null;

    /**
     * Whether the player can see the NPC: it shares the player's instance, or it was spawned into the player's
     * personal instance, for that player alone; and content does not keep it from them.
     */
    public visibleTo(player: Player): boolean {
        const instanceId = this.instanceId;
        const isHere = instanceId === player.instance.instanceId || instanceId === player.personalInstance.instanceId;
        return isHere && (this.seenBy?.(player) ?? true);
    }
}
