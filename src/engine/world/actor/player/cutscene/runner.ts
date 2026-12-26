import { findItem } from '@engine/config/config-handler';
import { darken, lighten, setDarkness } from '@engine/interface/fade';
import { tabIndex } from '@engine/interface/interface-state';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Hold, HoldBreak } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { DamageType } from '@engine/world/actor/update-flags';
import { projectileLockOn } from '@engine/world/actor/util';
import { type Arena, type ArenaCloseReason, openArena } from '@engine/world/arena';
import { type Direction, directionData } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import type { WorldItem } from '@engine/world/items/world-item';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import type { MusicHold } from '@engine/world/sound/player-music';
import type { LandscapeObject } from '@runejs/filestore';
import { cutsceneLength, cutsceneProblems, isActorStep, stageLevel } from './problems';
import { CYCLES_PER_TICK, projectileFlight } from './projectile';
import { type ActorStep, type Cutscene, type DialogueLine, PLAYER, type Step, type Tile, type WorldStep } from './schema';

/**
 * How a cutscene ended: played to the end, or cut short because the player died, logged out or was taken off its
 * stage. Either way the player has their camera, interface and freedom back.
 */
export type CutsceneOutcome = 'finished' | 'aborted';

export interface CutsceneOptions {
    /** Hears each tick of the cutscene's clock as it plays, with the steps that started on it. */
    onTick?: (tick: number, steps: Step[]) => void;
    /**
     * Called once it has played to its end and the player is back where it leaves them, before the picture lightens again: a quest
     * whose scroll stands there before the light does. Also when they log out while it stays dark for them there (`darkWhenBack`). Not
     * when it was cut short before.
     */
    onPutBack?: () => void;
    /**
     * NPCs of the world that play a part themselves, by the actor's name, instead of a copy made for the cutscene. Such an
     * NPC starts from where it stands (its walks count from there, not from the actor's `at`), does not wander meanwhile,
     * and goes back to what it did when the cutscene is over. A `despawn` step takes it out of the world as a death does: it
     * comes back after its respawn time, if its spawn has one.
     */
    cast?: Record<string, Npc>;
    /**
     * Plays a shared stage in the world everyone is in: other players see its actors, objects and spot animations. The camera,
     * the sounds and the words are the watching player's alone all the same.
     */
    openly?: boolean;
    /**
     * Called once its last step is over, in the tick its last line is clicked away, with the player still on the stage under its
     * camera; they are put back, and freed, when it is done. For a quest whose scroll stands over the scene until it is closed. Not
     * when the cutscene was cut short.
     */
    atEnd?: () => Promise<void>;
}

/** The NPCs of the world that are playing a part right now. */
const performing = new WeakSet<Npc>();

/** Whether an NPC of the world is playing a part in somebody's cutscene, and not to be called into another. */
export const isPerforming = (npc: Npc): boolean => performing.has(npc);

/** How long the screen stays going dark before what is behind it changes, when the cutscene does not say. */
const DARK_AFTER_TICKS = 4;
// How long a walk may run over its distance when it has no budget of its own
const WALK_GRACE_TICKS = 2;
// How long a cutscene's song plays on after it ends, for a fight that follows it to take the music over seamlessly
const MUSIC_LINGER_TICKS = 2;
const EXACT_DIRECTIONS = { NORTH: 0, EAST: 1, SOUTH: 2, WEST: 3 } as const;

type Abort = HoldBreak | ArenaCloseReason;

/**
 * Plays a cutscene for one player. The player is held for its length (see `PlayerLock`): their clicks do nothing,
 * they cannot log out and nothing attacks them. The cutscene paces itself on the world's ticks, as a fade does: a
 * player's tick queue would close the cutscene's own dialogue with its soft tasks. Whatever happens, the player
 * comes out with their own camera, minimap and tabs, with the cutscene's actors and objects gone.
 *
 * A cutscene with structural problems (`cutsceneProblems`) is refused before it starts; ids are the content
 * validator's to check.
 */
export const playCutscene = (player: Player, cutscene: Cutscene, options: CutsceneOptions = {}): Promise<CutsceneOutcome> =>
    playCutscenes(player, [{ cutscene, options }]);

/**
 * Plays cutscenes one straight after the other, as one to the player: a minimap or tabs that one of them hid stay hidden
 * into the next, and come back after the last. One cut short ends the row. All are checked before the first starts, and a
 * player already watching one is refused.
 */
export const playCutscenes = async (
    player: Player,
    row: ReadonlyArray<{ cutscene: Cutscene; options?: CutsceneOptions }>,
): Promise<CutsceneOutcome> => {
    // The lock would let a second hold in, and two cutscenes would play over one another
    if (player.lock.has('cutscene')) {
        throw new Error(`${player.username} is already watching a cutscene.`);
    }
    // Content is checked when it loads; this catches a cutscene built in code, before it holds anyone
    for (const { cutscene } of row) {
        const problems = cutsceneProblems(cutscene);
        if (problems.length !== 0) {
            throw new Error(`Cutscene ${cutscene.id} cannot be played: ${problems.join('; ')}`);
        }
    }
    let hidden: Hidden = { minimap: false, tabs: false };
    for (const [index, { cutscene, options }] of row.entries()) {
        const run = new CutsceneRun(player, cutscene, options ?? {}, hidden, index < row.length - 1);
        if ((await run.play()) !== 'finished') {
            return 'aborted';
        }
        hidden = run.hidden;
    }
    return 'finished';
};

/** What of the player's own screen is hidden: a black or locked minimap, and the side tabs. */
interface Hidden {
    minimap: boolean;
    tabs: boolean;
}

class CutsceneRun {
    private readonly hold: Hold;
    private readonly start: Position;
    private readonly level: number;
    private readonly fades: boolean;
    private readonly actors = new Map<string, Npc>();
    // Those of the actors who are the world's own, to be let go and not taken away
    private readonly borrowed = new Set<Npc>();
    private readonly spawnedObjects: LandscapeObject[] = [];
    private readonly hiddenObjects: LandscapeObject[] = [];
    private readonly items: WorldItem[] = [];
    // Walks to settle when their budget runs out: the actor is put on the last tile if it has not arrived, unless the
    // walk is forced
    private readonly settles: Array<{ tick: number; actor: Actor; tile: Tile; forced: boolean }> = [];
    private arena: Arena | null = null;
    private closingStage = false;
    private abortedBy: Abort | null = null;
    private readonly aborted: Promise<void>;
    private signalAbort!: () => void;
    /** On its way to black, or black; on its way back; darkened part of the way; or as ever. */
    private light: 'going' | 'coming' | 'dim' | 'plain' = 'plain';
    /** While the client is still at it: settles when it is through. */
    private lightChanging: Promise<void> | null = null;
    /** The light comes back over the first tick, unless its steps say otherwise. */
    private lightensAtFirst = false;
    // Whether the player has clicked a line away in the tick that is being played
    private clickedOn = false;
    // The player's own NPC look before a `transform` step gave them another, put back when the cutscene is over
    private ownLook: { npc: number | undefined } | null = null;
    // The music a `song` step took, given back when the cutscene is over
    private music: MusicHold | null = null;
    // Whether an `overlay` step has its interface over the game view
    private pictured = false;
    /** What follows, from when the player is back until it is told: owed to them even if they log out in the dark. */
    private owed: (() => void) | null = null;

    public constructor(
        private readonly player: Player,
        private readonly cutscene: Cutscene,
        private readonly options: CutsceneOptions,
        // As the cutscene before it in a row left them, and as this one does
        public readonly hidden: Hidden,
        // Whether another follows at once, and takes over what is hidden
        private readonly followed: boolean,
    ) {
        this.hidden = { ...hidden };
        this.start = player.position.copy();
        if (cutscene.end !== 'stay') {
            player.awayFrom = this.start.copy();
        }
        // The floor the checks gave the cutscene's tiles; a shared stage plays where the player is when it names none
        this.level = stageLevel(cutscene) ?? player.position.level;
        this.fades = cutscene.fade ?? true;
        this.aborted = new Promise(resolve => (this.signalAbort = resolve));
        this.hold = player.lock.hold('cutscene', { deathWaits: false });
        this.hold.onBroken(reason => this.broken(reason));
    }

    public async play(): Promise<CutsceneOutcome> {
        try {
            this.stopPlayer();
            this.dressScreen();
            if (this.cutscene.caption) {
                await this.speak([{ who: 'text', text: this.cutscene.caption, continue: false }]);
            }
            if (this.fades) {
                await this.goDark();
            }
            if (!this.abortedBy) {
                await this.setStage();
            }
            this.lightensAtFirst = this.fades;
            if (!this.abortedBy) {
                await this.playSteps();
            }
            if (!this.abortedBy && this.options.atEnd) {
                await Promise.race([this.options.atEnd(), this.aborted]);
            }
            if (!this.abortedBy && this.fades) {
                await this.goDark();
            }
            return this.abortedBy ? 'aborted' : 'finished';
        } finally {
            await this.cleanUp();
        }
    }

    private get stageInstance(): WorldInstance {
        return this.arena?.instance ?? (this.options.openly ? this.player.instance : this.player.personalInstance);
    }

    /** The player logged out or died: stop at the next chance, and on logout leave them saved where they started. */
    private broken(reason: HoldBreak): void {
        if (reason === 'logout' && !this.arena && this.cutscene.end !== 'stay') {
            // The save follows at once; an arena puts its player back by itself
            this.player.position = this.start.copy();
        }
        if (reason === 'logout') {
            // Nor is the cutscene's look saved with them
            this.restoreLook();
        }
        this.abort(reason);
        this.payOwed();
    }

    private payOwed(): void {
        const { owed } = this;
        this.owed = null;
        owed?.();
    }

    private abort(reason: Abort): void {
        if (this.abortedBy) {
            return;
        }
        this.abortedBy = reason;
        this.signalAbort();
    }

    /** One tick of the world, or less when the cutscene is cut short meanwhile. */
    private async tick(): Promise<void> {
        await Promise.race([activeWorld.ticks(1), this.aborted]);
    }

    private stopPlayer(): void {
        const player = this.player;
        player.interaction.cancel();
        player.walkingQueue.clear();
        player.interfaceState.closeAllSlots();
    }

    /** Hides what the cutscene hides all through. */
    private dressScreen(): void {
        const { hides } = this.cutscene;
        if (hides?.minimap) {
            this.showMinimap(hides.minimap);
        }
        if (hides?.tabs) {
            this.showTabs(false, hides.tabs === 'all' ? [] : hides.tabs.but);
        }
    }

    /**
     * Goes dark, and waits until what is behind the dark may change. That may be before it is black: the game moves the player two ticks
     * into it and lets it run on, the new place seen dimly for a moment (RVpmQL_ZljY, 12 March 2013, 7:15). When a step has it dark
     * already, or on its way, only what is still to go is waited for.
     */
    private async goDark(): Promise<void> {
        if (this.light === 'going') {
            await Promise.race([this.lightChanging, this.aborted]);
            return;
        }
        this.fade('out');
        for (let tick = 0; tick < (this.cutscene.darkAfter ?? DARK_AFTER_TICKS) && !this.abortedBy; tick++) {
            await this.tick();
        }
    }

    /** Starts the client darkening or lightening the view, which it then does by itself. */
    private fade(direction: 'in' | 'out'): void {
        this.lightensAtFirst = false;
        const light = direction === 'out' ? 'going' : 'coming';
        if (this.light === light || (direction === 'in' && this.light === 'plain')) {
            return;
        }
        this.light = light;
        const changing = (direction === 'out' ? darken(this.player) : lighten(this.player)).then(() => {
            // Not when a step has changed the light since
            if (this.lightChanging !== changing) {
                return;
            }
            this.lightChanging = null;
            if (light === 'coming') {
                this.light = 'plain';
            } else {
                // For as long as the cutscene keeps it so: the client's own would let go after a while
                setDarkness(this.player, 4);
            }
        });
        this.lightChanging = changing;
    }

    private setDarkness(level: 0 | 1 | 2 | 3 | 4): void {
        this.lightensAtFirst = false;
        this.lightChanging = null;
        this.light = level === 0 ? 'plain' : level === 4 ? 'going' : 'dim';
        setDarkness(this.player, level);
    }

    private lightenAtFirst(): void {
        if (this.lightensAtFirst) {
            this.fade('in');
        }
    }

    private async setStage(): Promise<void> {
        const { cutscene, player } = this;
        if (cutscene.stage !== 'shared') {
            const around = this.position(cutscene.stage.around);
            const arena = openArena(player, {
                around,
                radiusChunks: cutscene.stage.radiusChunks ?? 1,
                more: cutscene.stage.more,
                cut: cutscene.stage.cut,
                sealed: true,
            });
            this.arena = arena;
            arena.onClose(reason => {
                if (!this.closingStage) {
                    this.abort(reason);
                }
            });
        }
        if (cutscene.player?.at) {
            this.place(player, cutscene.player.at);
        }
        if (cutscene.player?.face) {
            this.faceDirection(player, cutscene.player.face);
        }
        for (const [name, actor] of Object.entries(cutscene.actors ?? {})) {
            if ((actor.enters ?? 0) === 0) {
                await this.spawn(name);
            }
        }
    }

    private async spawn(name: string): Promise<void> {
        const declared = this.cutscene.actors?.[name];
        if (!declared || this.actors.has(name)) {
            return;
        }
        const own = this.options.cast?.[name];
        if (own) {
            own.haltRandomMovement();
            performing.add(own);
            this.borrowed.add(own);
            this.actors.set(name, own);
            return;
        }
        const { npc: key, face = 'SOUTH', strolls = 0 } = declared;
        const npc = await activeWorld.spawnNpc(key, this.position(declared.at), face, strolls, this.stageInstance, { respawn: false });
        this.actors.set(name, npc);
    }

    private async playSteps(): Promise<void> {
        const length = cutsceneLength(this.cutscene);
        const steps = this.cutscene.steps;
        let next = 0;
        for (let clock = 0; clock < length && !this.abortedBy; clock++) {
            for (const [name, actor] of Object.entries(this.cutscene.actors ?? {})) {
                if (actor.enters === clock && clock > 0) {
                    await this.spawn(name);
                }
            }
            this.clickedOn = false;
            const now: Step[] = [];
            while (next < steps.length && steps[next].at === clock) {
                now.push(steps[next++]);
            }
            this.options.onTick?.(clock, now);
            for (const step of now) {
                if (this.abortedBy) {
                    return;
                }
                await this.playStep(step);
            }
            this.settleWalks(clock);
            if (clock === length - 1 && this.clickedOn && !this.lightChanging && !this.lightensAtFirst) {
                // What follows its last word follows in the tick of the click
                return;
            }
            this.lightenAtFirst();
            await this.tick();
        }
    }

    private async playStep(step: Step): Promise<void> {
        if (isActorStep(step)) {
            this.playActorStep(step);
            return;
        }
        await this.playWorldStep(step);
    }

    private actor(ref: string): Actor | null {
        if (ref === PLAYER) {
            return this.player;
        }
        const npc = this.actors.get(ref);
        // One of the world's own may be killed by somebody else meanwhile
        return npc?.exists ? npc : null;
    }

    private playActorStep(step: ActorStep): void {
        const actor = this.actor(step.actor);
        if (!actor) {
            return;
        }
        if (step.teleport) {
            this.place(actor, step.teleport);
        }
        if (step.exactMove && actor === this.player) {
            const { to, ticks, direction } = step.exactMove;
            this.player.exactMove(this.position(to), ticks * CYCLES_PER_TICK, EXACT_DIRECTIONS[direction], this.arena !== null);
        }
        const path = step.walk ?? step.run;
        if (path) {
            this.walk(actor, path, step.run !== undefined, step.at, step.ticks, step.forced === true);
        }
        if (step.face !== undefined) {
            const target = typeof step.face === 'string' ? this.actor(step.face) : this.position(step.face);
            if (target) {
                actor.face(target, false, false, false);
            }
        }
        if (step.anim !== undefined) {
            if (step.anim === null) {
                actor.stopAnimation();
            } else {
                actor.playAnimation(step.anim);
            }
        }
        if (step.gfx) {
            actor.playGraphics({ id: step.gfx.id, height: step.gfx.height ?? 0, delay: step.gfx.delay ?? 0 });
        }
        if (step.hit) {
            const { damage, left, of } = step.hit;
            actor.updateFlags.addDamage(damage, damage > 0 ? DamageType.DAMAGE : DamageType.NO_DAMAGE, left, of);
        }
        if (step.say) {
            actor.overhead(step.say);
        }
        if (step.transform) {
            if (actor === this.player) {
                this.ownLook ??= { npc: this.player.savedMetadata.npcTransformation };
                this.player.transformInto(step.transform);
            } else {
                (actor as Npc).transformInto(step.transform);
            }
        }
        if (step.hidden !== undefined && actor === this.player) {
            this.player.setUnseen(step.hidden);
        }
        if (step.strolls && actor !== this.player) {
            (actor as Npc).strollFromHere(step.strolls);
        }
        if (step.despawn) {
            const npc = actor as Npc;
            npc.kill(this.borrowed.delete(npc));
            performing.delete(npc);
            this.actors.delete(step.actor);
        }
    }

    private walk(actor: Actor, path: Tile[], running: boolean, at: number, budget: number | undefined, forced: boolean): void {
        const queue = actor.walkingQueue;
        queue.clear();
        // A new walk replaces the one the actor was on, and its settling with it
        for (let i = this.settles.length - 1; i >= 0; i--) {
            if (this.settles[i].actor === actor) {
                this.settles.splice(i, 1);
            }
        }
        queue.valid = true;
        queue.speed = running ? 'run' : 'walk';
        // A cutscene's walk goes where it is told: nobody standing in the way holds it up
        queue.scripted = true;
        // A forced walk goes through walls as well, as Lost City's ~forcemove (agility.rs2:123-128); set before the
        // steps are added, which checks them
        queue.forced = forced;
        let tiles = 0;
        let from: Tile = actor.position;
        for (const tile of path) {
            tiles += Math.max(Math.abs(tile.x - from.x), Math.abs(tile.y - from.y));
            queue.add(tile.x, tile.y);
            from = tile;
        }
        const needs = Math.ceil(tiles / (running ? 2 : 1));
        this.settles.push({ tick: at + (budget ?? needs + WALK_GRACE_TICKS), actor, tile: path[path.length - 1], forced });
    }

    private settleWalks(clock: number): void {
        for (let i = this.settles.length - 1; i >= 0; i--) {
            const { tick, actor, tile, forced } = this.settles[i];
            if (tick > clock) {
                continue;
            }
            this.settles.splice(i, 1);
            actor.walkingQueue.speed = null;
            if (forced) {
                // Every step of a forced walk is taken, so it is not snapped; once it is over the actor keeps to the map
                if (!actor.walkingQueue.moving()) {
                    actor.walkingQueue.forced = false;
                }
                continue;
            }
            if (actor.position.x !== tile.x || actor.position.y !== tile.y) {
                actor.walkingQueue.clear();
                this.place(actor, tile);
            }
        }
    }

    private async playWorldStep(step: WorldStep): Promise<void> {
        const { player } = this;
        if ('camera' in step) {
            if (step.camera === 'reset') {
                player.camera.reset();
                return;
            }
            const { moveTo, lookAt, speed } = step.camera;
            if (moveTo) {
                player.camera.moveTo(moveTo, speed);
            }
            if (lookAt) {
                player.camera.lookAt(lookAt, speed);
            }
        } else if ('shake' in step) {
            const { axis, jitter, amplitude, frequency } = step.shake;
            player.camera.shake(axis, jitter, amplitude, frequency);
        } else if ('fade' in step) {
            this.fade(step.fade);
        } else if ('darkness' in step) {
            this.setDarkness(step.darkness as 0 | 1 | 2 | 3 | 4);
        } else if ('dialogue' in step) {
            await this.speak(step.dialogue);
        } else if ('object' in step) {
            this.changeObject(step.object);
        } else if ('groundItem' in step) {
            this.changeGroundItem(step.groundItem);
        } else if ('spotAnim' in step) {
            const { id, at, height, delay } = step.spotAnim;
            this.stageInstance.playGraphic(this.position(at), id, height ?? 0, delay ?? 0);
        } else if ('sound' in step) {
            const { id, delay = 0, from, radius } = step.sound;
            if (from) {
                player.outgoingPackets.playSoundAtPosition(id, from.x, from.y, 1, radius, delay);
            } else {
                player.playSound(id, 1, delay);
            }
        } else if ('overlay' in step) {
            this.showPicture(step.overlay);
        } else if ('projectile' in step) {
            this.fire(step.projectile);
        } else if ('jingle' in step) {
            player.music.jingle(typeof step.jingle === 'number' ? `rs:jingle_${step.jingle}` : step.jingle);
        } else if ('song' in step) {
            if (this.music) {
                this.music.change(step.song);
            } else {
                this.music = player.music.hold(step.song);
            }
        } else if ('message' in step) {
            player.sendMessage(step.message);
        } else if ('minimap' in step) {
            this.showMinimap(step.minimap);
        } else if ('tabs' in step) {
            this.showTabs(step.tabs === 'shown');
        }
    }

    /**
     * Shows each line in the chatbox and waits for the player to click on. The cutscene's clock stands still until
     * they have, but the light goes on changing; closing the chatbox skips the rest of the lines.
     */
    private async speak(lines: DialogueLine[]): Promise<void> {
        for (const line of lines) {
            // An actor on stage speaks with their own face; a narrator off stage by their config's
            const speaker = line.actor ? this.actors.get(line.actor) : line.npc;
            const participants = speaker ? [this.player, { npc: speaker, key: 'npc', name: line.name }] : [this.player];
            // A line without continue is up as soon as it is shown, and the clock goes on
            const options = line.continue === false ? { held: true } : undefined;
            let shown: boolean;
            if (!options) {
                this.lightenAtFirst();
            }
            try {
                shown = await Promise.race([dialogue(participants, [dialogueLine(line)], options), this.aborted.then(() => false)]);
            } catch {
                shown = false;
            }
            if (!shown || this.abortedBy) {
                return;
            }
            this.clickedOn = !options;
        }
    }

    private changeObject(change: Extract<WorldStep, { object: unknown }>['object']): void {
        const instance = this.stageInstance;
        if ('add' in change) {
            const { id, at, type, rotation } = change.add;
            const position = this.position(at);
            const object: LandscapeObject = {
                objectId: id,
                x: position.x,
                y: position.y,
                level: position.level,
                type: type ?? 10,
                orientation: rotation ?? 0,
            };
            instance.spawnGameObject(object);
            this.spawnedObjects.push(object);
            return;
        }
        if ('animate' in change) {
            const object = this.objectAt(change.animate.id, this.position(change.animate.at));
            if (object) {
                instance.animateGameObject(object, change.animate.anim);
            }
            return;
        }
        const position = this.position(change.remove.at);
        const spawned = this.spawnedObjects.findIndex(
            object => object.objectId === change.remove.id && object.x === position.x && object.y === position.y,
        );
        if (spawned !== -1) {
            instance.despawnGameObject(this.spawnedObjects[spawned]);
            this.spawnedObjects.splice(spawned, 1);
            return;
        }
        const { object, cacheOriginal } = activeWorld.findObjectAtLocation(this.player, change.remove.id, position);
        if (object && cacheOriginal) {
            instance.hideGameObject(object);
            this.hiddenObjects.push(object);
        }
    }

    private fire(projectile: Extract<WorldStep, { projectile: unknown }>['projectile']): void {
        const from = this.endpoint(projectile.from);
        const to = this.endpoint(projectile.to);
        if (!from || !to) {
            return;
        }
        // Locked on to an actor target, so the client follows it if it moves
        const target = typeof projectile.to === 'string' ? this.actor(projectile.to) : null;
        const lockon = target ? projectileLockOn(target) : 0;
        const flight = projectileFlight(projectile);
        this.player.outgoingPackets.sendProjectile(
            from,
            to.x - from.x,
            to.y - from.y,
            projectile.gfx,
            flight.startHeight,
            flight.endHeight,
            flight.duration,
            lockon,
            flight.delay,
            flight.slope,
            flight.offset,
        );
    }

    private endpoint(end: Tile | string): Position | null {
        if (typeof end === 'string') {
            return this.actor(end)?.position.copy() ?? null;
        }
        return this.position(end);
    }

    private changeGroundItem(change: Extract<WorldStep, { groundItem: unknown }>['groundItem']): void {
        if ('add' in change) {
            const item = findItem(change.add.item);
            if (item) {
                this.items.push(
                    this.stageInstance.spawnWorldItem(
                        { itemId: item.gameId, amount: change.add.amount ?? 1 },
                        this.position(change.add.at),
                    ),
                );
            }
            return;
        }
        const position = this.position(change.remove.at);
        const gameId = findItem(change.remove.item)?.gameId;
        const index = this.items.findIndex(item => item.itemId === gameId && item.position.equals(position));
        if (index !== -1) {
            this.stageInstance.despawnWorldItem(this.items[index]);
            this.items.splice(index, 1);
        }
    }

    /** An object on a tile: one the cutscene put there, or the map's own. */
    private objectAt(id: number, position: Position): LandscapeObject | null {
        const spawned = this.spawnedObjects.find(object => object.objectId === id && object.x === position.x && object.y === position.y);
        return spawned ?? activeWorld.findObjectAtLocation(this.player, id, position).object;
    }

    private showPicture(widgetId: number | null): void {
        this.player.interfaceState.showPicture(widgetId);
        this.pictured = widgetId !== null;
    }

    private showMinimap(as: 'normal' | 'locked' | 'black'): void {
        const state = { normal: MinimapState.NORMAL, locked: MinimapState.UNCLICKABLE, black: MinimapState.BLACK }[as];
        this.player.outgoingPackets.setMinimapState(state);
        this.hidden.minimap = state !== MinimapState.NORMAL;
    }

    /**
     * Hides the side tabs without forgetting them (straight to the client, past the player's own record), or puts back
     * what each held, as the player's record has it. Hiding leaves those named in `but` alone.
     */
    private showTabs(shown: boolean, but: string[] = []): void {
        for (const [name, index] of Object.entries(tabIndex)) {
            if (shown) {
                this.player.setSidebarWidget(index, this.player.sidebarWidget(index));
            } else if (!but.includes(name)) {
                this.player.outgoingPackets.sendTabWidget(index, null);
            }
        }
        this.hidden.tabs = !shown;
    }

    private position(tile: Tile): Position {
        return new Position(tile.x, tile.y, tile.level ?? this.level);
    }

    /**
     * Whether a move of the player stays in the arena they are in, which then does not count it as leaving: the stage's
     * own copy, or an arena they were already in (a shared stage inside a boss's arena: an opening before the fight).
     */
    private withinArena(to: Position): boolean {
        const around = this.player.arena;
        return this.arena !== null || (around !== null && areaContains(around.bounds, to));
    }

    private place(actor: Actor, tile: Tile): void {
        const to = this.position(tile);
        if (actor === this.player) {
            // No region reload, which would drop the client's cutscene camera, the stage's objects and its spot animations
            this.player.jumpTo(to, this.withinArena(to));
        } else {
            actor.teleport(to);
        }
    }

    /** Gives the player back the look they had before a `transform` or a `hidden` step. */
    private restoreLook(): void {
        if (this.player.unseen) {
            this.player.setUnseen(false);
        }
        if (this.ownLook) {
            this.player.transformInto(this.ownLook.npc ?? null);
            this.ownLook = null;
        }
    }

    private faceDirection(actor: Actor, direction: Direction): void {
        const { deltaX, deltaY } = directionData[direction];
        actor.face(new Position(actor.position.x + deltaX, actor.position.y + deltaY, actor.position.level), false, false, false);
    }

    private async cleanUp(): Promise<void> {
        const { player } = this;
        const reason = this.abortedBy;
        const last = player.position.copy();
        player.awayFrom = null;

        player.camera.reset();
        this.music?.release({ lingerTicks: MUSIC_LINGER_TICKS });
        this.music = null;
        const handsOver = this.followed && reason === null;
        const undress = (): void => {
            if (this.hidden.minimap && !handsOver) {
                player.outgoingPackets.setMinimapState(MinimapState.NORMAL);
            }
            if (this.hidden.tabs && !handsOver) {
                this.showTabs(true);
            }
        };
        const darkWhenBack = (reason === null && this.fades && this.cutscene.darkWhenBack) || 0;
        const dressesAtOnce = darkWhenBack === 0 || !!this.cutscene.dressedInTheDark;
        if (dressesAtOnce) {
            undress();
        }
        if (this.pictured) {
            this.showPicture(null);
        }
        this.restoreLook();
        player.walkingQueue.speed = null;
        player.walkingQueue.clear();
        player.stopAnimation();
        player.clearFaceActor();
        // A line cut off in the middle goes from the client's screen too, which closing it here alone does not see to. One that stood to
        // the end without a click, a caption too, stays up until what follows takes its place, as filmed (QcLBljlGwOo, 6:37)
        const lineStands = player.interfaceState.chatboxWidget !== null;
        if (lineStands && reason !== null) {
            player.interfaceState.closeAllSlots();
        } else if (lineStands) {
            player.interfaceState.closeWidget('chatbox');
        }

        for (const npc of this.actors.values()) {
            if (!this.borrowed.has(npc)) {
                npc.despawn();
            } else if (npc.exists) {
                npc.resumeWandering();
            }
            performing.delete(npc);
        }
        this.actors.clear();
        this.borrowed.clear();
        for (const object of this.spawnedObjects.splice(0)) {
            this.stageInstance.despawnGameObject(object);
        }
        for (const object of this.hiddenObjects.splice(0)) {
            this.stageInstance.showGameObject(object);
        }
        for (const item of this.items.splice(0)) {
            this.stageInstance.despawnWorldItem(item);
        }

        // A death or a logout has already taken the player where they are going; anything else is put where the
        // cutscene says
        const putBack = reason === null || reason === 'closed';
        // A dying player's respawn closes the stage as a death; anything else closes it here
        if (this.arena?.open && reason !== 'death') {
            this.closingStage = true;
            this.arena.close();
        }
        if (putBack) {
            const end = this.cutscene.end ?? 'return';
            if (end === 'stay') {
                if (!player.position.equals(last)) {
                    player.teleport(last, true, this.withinArena(last));
                }
            } else if (end === 'return') {
                if (!this.arena) {
                    player.teleport(this.start, true, this.withinArena(this.start));
                }
            } else {
                const at = this.position(end.at);
                player.teleport(at, true, this.withinArena(at));
            }
        }

        try {
            if (reason === null) {
                this.owed = this.options.onPutBack ?? null;
                if (darkWhenBack !== 0) {
                    for (let tick = 0; tick < darkWhenBack && !this.abortedBy; tick++) {
                        await this.tick();
                    }
                    if (!dressesAtOnce) {
                        undress();
                    }
                }
                this.payOwed();
            }
        } finally {
            // Whatever the quest's own part did, the player gets their light and their freedom back
            if (reason === null && (this.fades || this.cutscene.lightens)) {
                this.lightChanging = null;
                await Promise.race([lighten(player), this.aborted]);
            } else if (this.light !== 'plain') {
                this.setDarkness(0);
            }
            if (lineStands && !player.interfaceState.hasAnyOpen()) {
                player.interfaceState.closeAllSlots();
            }
            this.hold.release();
        }
    }
}

/** The dialogue engine names a line's speaker by the parameter name of the function that returns it. */
const dialogueLine = (line: DialogueLine) => {
    const emote = line.emote ? Emote[line.emote] : Emote.GENERIC;
    switch (line.who) {
        case 'npc':
            return (npc: unknown) => [emote, line.text];
        case 'player':
            return (player: unknown) => [emote, line.text];
        case 'text':
            return (text: unknown) => line.text;
    }
};
