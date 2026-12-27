import { SongKeySchema } from '@engine/config/song-registry';
import { tabIndex } from '@engine/interface/interface-state';
import { Emote } from '@engine/world/actor/dialogue';
import { FARTHEST_HEARD, LATEST_BEGUN } from '@engine/world/sound/placed-sound';
import { z } from 'zod';

/**
 * A cutscene as data: who is on stage, where the camera is, and what happens on which tick. The runner
 * (`runner.ts`) plays it for one player; quest content writes it as JSON. See docs/CUTSCENES.md.
 *
 * Ticks count from the start of the cutscene's own clock, which stands still while a dialogue waits for the player.
 */

/** The longest a cutscene may run, in ticks of its clock: two minutes. */
export const MAX_CUTSCENE_TICKS = 200;

const Name = z.string().regex(/^[a-z0-9_]+$/, 'lower case letters, digits and underscores');
const ConfigKey = z.string().regex(/^rs:[A-Za-z0-9_:]+$/, 'a config key such as rs:bucket');
const Tick = z.int().min(0).max(MAX_CUTSCENE_TICKS);
const Byte = z.int().min(0).max(255);

export const Tile = z.strictObject({
    x: z.int().min(0),
    y: z.int().min(0),
    /** The floor; the stage's floor when absent. */
    level: z.int().min(0).max(3).optional(),
});
export type Tile = z.infer<typeof Tile>;

export const Direction = z.enum(['NORTH', 'SOUTH', 'EAST', 'WEST', 'NORTHEAST', 'NORTHWEST', 'SOUTHEAST', 'SOUTHWEST']);

const TabName = z.string().refine(name => Object.hasOwn(tabIndex, name), 'the name of a side tab, as in tabIndex');

/** A declared actor's name, or the player watching. */
export const ActorRef = Name;
export const PLAYER = 'player';

export const CameraTarget = z.strictObject({
    x: z.int().min(0),
    y: z.int().min(0),
    /** World units above the ground at the tile, 128 to a tile. */
    height: z.int().min(0).max(4000),
});

/**
 * The client moves the camera `base` units plus `scale` thousandths of the distance left, every 20 ms (30 times a
 * tick). Absent, the camera is there at once (base 0, scale 100). A scale of 100 or more is also at once, and the
 * client keeps both rates all the same: every cycle after, it turns the camera by them to keep it on its look target
 * (client Game.java:1158-1260, CutsceneCameraMoveToMessageHandler.java), so a snap's rates show when the camera or its
 * target moves later. RuneScript sends them as written (Lost City's CAM_MOVETO), and recordings snap with rates such
 * as 232 and 0. The client divides in whole units, so base 0 stops 1000/scale units short of the target and a small
 * move never starts: the slowest move that arrives is base 1 (thirty units a tick), and base 1 with a scale of 20 to
 * 50 eases out and arrives. Larger bases are fast: base 2 turns about ten degrees a tick.
 */
export const CameraSpeed = z.strictObject({
    base: Byte,
    scale: Byte,
});

export const CameraStep = z.union([
    z.literal('reset'),
    z
        .strictObject({
            moveTo: CameraTarget.optional(),
            lookAt: CameraTarget.optional(),
            speed: CameraSpeed.optional(),
        })
        .refine(camera => camera.moveTo !== undefined || camera.lookAt !== undefined, {
            message: 'a camera step moves the camera, aims it, or both',
        }),
]);

export const Shake = z.strictObject({
    axis: z.enum(['x', 'height', 'y', 'yaw', 'pitch']),
    jitter: Byte,
    amplitude: Byte,
    frequency: Byte,
});

/** What an actor does on a tick. Several at once are allowed: a knight can draw his sword, shout and turn. */
export const ActorStep = z
    .strictObject({
        at: Tick,
        actor: ActorRef,
        /** Walk (or run) through these tiles in turn, in straight lines between them. */
        walk: z.array(Tile).min(1).max(16).optional(),
        run: z.array(Tile).min(1).max(16).optional(),
        /**
         * How many ticks the walk may take; the actor is put on the last tile when they run out, unless the walk is
         * forced.
         */
        ticks: z.int().min(1).max(MAX_CUTSCENE_TICKS).optional(),
        /**
         * The walk takes every step as given, through walls and over tiles the map refuses, and is never snapped to
         * its end: Lost City's `~forcemove`, which steps the player a tile a tick and "doesnt respect clipping"
         * (content-377 skill_agility/scripts/agility.rs2:18-43, 123-128).
         */
        forced: z.literal(true).optional(),
        /**
         * The walk need not be over when the cutscene is: someone running off while the last words are read, which a quick
         * reader cuts short.
         */
        cutShort: z.literal(true).optional(),
        /** Turn to a tile or to another actor (or the player). */
        face: z.union([Tile, ActorRef]).optional(),
        /** An animation (sequence) id, or one that begins so many client cycles (20 ms) into the tick; null stops the one playing. */
        anim: z
            .union([z.int().min(0).max(65534), z.strictObject({ id: z.int().min(0).max(65534), delay: z.int().min(0).max(255) })])
            .nullable()
            .optional(),
        /** A spot animation on the actor. */
        gfx: z
            .strictObject({
                id: z.int().min(0).max(65534),
                height: z.int().min(0).max(65535).optional(),
                delay: z.int().min(0).max(65535).optional(),
            })
            .optional(),
        /**
         * A hit splat and the bar of hitpoints over the actor's head, for show: nobody is hurt. `left` of `of` hitpoints
         * are left on the bar once it has landed.
         */
        hit: z
            .strictObject({
                damage: z.int().min(0).max(255),
                left: z.int().min(0),
                of: z.int().min(1),
            })
            .refine(hit => hit.left <= hit.of, { message: 'a bar has no more left than there is of it', path: ['left'] })
            .optional(),
        /** Words over the actor's head. */
        say: z.string().min(1).max(80).optional(),
        /**
         * An NPC actor becomes another NPC (by config key) where it stands; the player takes an NPC's look (the
         * appearance's NPC form) until the cutscene ends: Aris's vision plays the player as Wally.
         */
        transform: ConfigKey.optional(),
        /** The player only: out of the picture where they stand (true), or back in it. They are back when the cutscene ends. */
        hidden: z.boolean().optional(),
        /** Put the actor on a tile at once. */
        teleport: Tile.optional(),
        /**
         * The player only: moved along a straight line to a tile over some ticks, facing one way, as a jump or a
         * knockback moves them. NPCs have no such move in this client; they walk, run or teleport.
         */
        exactMove: z
            .strictObject({
                to: Tile,
                ticks: z.int().min(1).max(10),
                direction: z.enum(['NORTH', 'EAST', 'SOUTH', 'WEST']),
            })
            .optional(),
        /** From here on an NPC actor strolls about, up to this many tiles from where it stands. */
        strolls: z.int().min(1).max(16).optional(),
        /** Take the actor off the stage. */
        despawn: z.literal(true).optional(),
    })
    .refine(
        step =>
            [
                step.walk,
                step.run,
                step.face,
                step.anim,
                step.gfx,
                step.hit,
                step.say,
                step.transform,
                step.hidden,
                step.teleport,
                step.exactMove,
                step.strolls,
                step.despawn,
            ].some(part => part !== undefined),
        { message: 'an actor step does something' },
    )
    .refine(step => [step.walk, step.run, step.teleport, step.exactMove].filter(Boolean).length <= 1, {
        message: 'an actor walks, runs, teleports or moves exactly in one step, not several of them',
    })
    .refine(step => step.ticks === undefined || step.walk !== undefined || step.run !== undefined, {
        message: 'ticks is the budget of a walk or run',
        path: ['ticks'],
    })
    .refine(step => step.forced === undefined || step.walk !== undefined || step.run !== undefined, {
        message: 'forced is a kind of walk or run',
        path: ['forced'],
    })
    .refine(step => step.cutShort === undefined || step.walk !== undefined || step.run !== undefined, {
        message: 'only a walk or run can be cut short',
        path: ['cutShort'],
    });

export const DialogueLine = z
    .strictObject({
        /** `npc` lines are spoken by `actor`, or by `npc` off stage (a narrator: their head, nobody spawned); `text` is narration. */
        who: z.enum(['npc', 'player', 'text']),
        actor: ActorRef.optional(),
        npc: ConfigKey.optional(),
        emote: z.enum(Emote).optional(),
        /** The name over an npc line's head: the speaker's own when absent ("Dark wizards" for a chorus). */
        name: z.string().min(1).max(40).optional(),
        text: z.string().min(1).max(400),
        /**
         * False: the line shows without "Click here to continue" and the cutscene goes on at once; it stays in the
         * chatbox until the next dialogue replaces it, as the game times a line of its own. The last line of its step.
         */
        continue: z.literal(false).optional(),
    })
    .refine(line => (line.who === 'npc') === (line.actor !== undefined || line.npc !== undefined), {
        message: 'an npc line names who speaks it, an actor or an npc, and only npc lines do',
        path: ['actor'],
    })
    .refine(line => line.actor === undefined || line.npc === undefined, {
        message: 'an npc line is spoken by an actor on stage or by an npc off stage, not both',
        path: ['npc'],
    })
    .refine(line => line.name === undefined || line.who === 'npc', {
        message: 'only an npc line has a name over its head',
        path: ['name'],
    });

export const ObjectChange = z.union([
    z.strictObject({
        add: z.strictObject({
            id: z.int().min(0),
            at: Tile,
            /** The object's shape: 10 a free-standing object, 0 a straight wall, 22 a floor decoration. */
            type: z.int().min(0).max(22).optional(),
            rotation: z.int().min(0).max(3).optional(),
        }),
    }),
    z.strictObject({
        remove: z.strictObject({
            id: z.int().min(0),
            at: Tile,
        }),
    }),
    /** An animation on an object standing on its tile, the map's or one the cutscene put there: a door swinging open. */
    z.strictObject({
        animate: z.strictObject({
            id: z.int().min(0),
            at: Tile,
            anim: z.int().min(0).max(65534),
        }),
    }),
]);

export const GroundItemChange = z.union([
    z.strictObject({ add: z.strictObject({ item: ConfigKey, at: Tile, amount: z.int().min(1).optional() }) }),
    z.strictObject({ remove: z.strictObject({ item: ConfigKey, at: Tile }) }),
]);

export const WorldStep = z.union([
    z.strictObject({ at: Tick, camera: CameraStep }),
    z.strictObject({ at: Tick, shake: Shake }),
    z.strictObject({ at: Tick, fade: z.enum(['in', 'out']) }),
    z.strictObject({ at: Tick, darkness: z.int().min(0).max(4) }),
    z.strictObject({ at: Tick, dialogue: z.array(DialogueLine).min(1).max(12) }),
    z.strictObject({ at: Tick, object: ObjectChange }),
    z.strictObject({ at: Tick, groundItem: GroundItemChange }),
    z.strictObject({
        at: Tick,
        spotAnim: z.strictObject({
            id: z.int().min(0).max(65534),
            at: Tile,
            height: Byte.optional(),
            delay: z.int().min(0).max(65535).optional(),
        }),
    }),
    z.strictObject({
        at: Tick,
        /**
         * A sound effect for the player, after `delay` client cycles of 20 ms (none when absent). With `from`, it comes from
         * a tile and is heard within `radius` tiles of it, fainter with the distance; its delay is then 255 at most.
         */
        sound: z
            .strictObject({
                id: z.int().min(0).max(65535),
                delay: z.int().min(0).max(65535).optional(),
                from: Tile.optional(),
                radius: z.int().min(1).max(FARTHEST_HEARD).optional(),
            })
            .refine(sound => (sound.from === undefined) === (sound.radius === undefined), {
                message: 'a sound from a tile says how far it is heard, and only such a sound does',
                path: ['radius'],
            })
            .refine(sound => sound.from === undefined || (sound.delay ?? 0) <= LATEST_BEGUN, {
                message: `the delay of a sound from a tile is ${LATEST_BEGUN} at most`,
                path: ['delay'],
            }),
    }),
    /** An interface drawn over the game view, under any fade or darkness, or null for none: a cracked lens, a spyglass. */
    z.strictObject({ at: Tick, overlay: z.int().min(0).max(65534).nullable() }),
    z.strictObject({
        at: Tick,
        /**
         * A spell, an arrow or a thrown thing flying from a tile or actor to another, locked on to an actor target.
         * `delay`, `duration`, `slope` and `offset` are the packet's own numbers, as RuneScript's
         * `projanim_map(from, to, spotanim, srcHeight, dstHeight, delay, duration, peak, arc)` gives them per call
         * (Lost City content-377 engine.rs2:70-74, skill_combat/scripts/projectile.rs2:25-29).
         */
        projectile: z
            .strictObject({
                from: z.union([Tile, ActorRef]),
                to: z.union([Tile, ActorRef]),
                gfx: z.int().min(0).max(65534),
                /** How long it flies, in ticks after its delay; one tick when absent. Not with `duration`. */
                ticks: z.int().min(1).max(10).optional(),
                /** Heights above the ground at each end, in units of 4. */
                startHeight: Byte.optional(),
                endHeight: Byte.optional(),
                /** Client cycles (20 ms, 30 a tick) before it sets off; 0 when absent. */
                delay: z.int().min(0).max(65535).optional(),
                /**
                 * The client cycle it lands on, counted from when it is sent with its delay included, as RuneScript's
                 * duration; when absent, `delay` plus `ticks` of 30 cycles.
                 */
                duration: z.int().min(1).max(65535).optional(),
                /**
                 * The arc's slope, 16 (a spell's) when absent; 0 flies flat. RuneScript's peak: the angle it sets off
                 * at, in 256ths of a turn (client Projectile.java:101).
                 */
                slope: Byte.optional(),
                /**
                 * How far along its line it starts, 64 when absent. RuneScript's arc: world units (128 a tile) from
                 * the start tile toward the target (client Projectile.java:92-93).
                 */
                offset: Byte.optional(),
            })
            .refine(projectile => projectile.duration === undefined || projectile.ticks === undefined, {
                message: 'a projectile flies for ticks or until its duration, not both',
                path: ['duration'],
            })
            .refine(projectile => projectile.duration === undefined || projectile.duration > (projectile.delay ?? 0), {
                message: "a projectile's duration counts from when it is sent and includes its delay: it is longer",
                path: ['duration'],
            }),
    }),
    /** A jingle over the music: a key (rs:jingle_<id> for the game's own) or the jingle archive's id. */
    z.strictObject({ at: Tick, jingle: z.union([z.int().min(0).max(65535), SongKeySchema]) }),
    /**
     * A song from here on, until the cutscene is over and a moment after, so a fight that follows can carry it on:
     * the area's song comes back unless something else takes the music.
     */
    z.strictObject({ at: Tick, song: SongKeySchema }),
    z.strictObject({ at: Tick, message: z.string().min(1).max(80) }),
    z.strictObject({ at: Tick, minimap: z.enum(['normal', 'locked', 'black']) }),
    z.strictObject({ at: Tick, tabs: z.enum(['shown', 'hidden']) }),
]);

export const Step = z.union([ActorStep, WorldStep]);
export type Step = z.infer<typeof Step>;
export type Shake = z.infer<typeof Shake>;
export type ActorStep = z.infer<typeof ActorStep>;
export type WorldStep = z.infer<typeof WorldStep>;

export const ActorDeclaration = z.strictObject({
    npc: ConfigKey,
    at: Tile,
    face: Direction.optional(),
    /** The tick the actor steps onto the stage; on the stage from the start when absent. */
    enters: Tick.optional(),
    /** How many tiles from there it strolls about by itself, as an NPC of the world does; it stands still when absent. For one no step walks. */
    strolls: z.int().min(1).max(16).optional(),
});

/** More chunks of a private copy on some sides than its radius gives it. */
export const MoreChunks = z.strictObject({
    north: z.int().min(1).max(3).optional(),
    east: z.int().min(1).max(3).optional(),
    south: z.int().min(1).max(3).optional(),
    west: z.int().min(1).max(3).optional(),
});

export const Stage = z.union([
    /** In place, in the shared world. Actors and objects are the player's alone; everyone else is still about. */
    z.literal('shared'),
    /**
     * A private copy of the place for the player alone, around a tile: nobody else is in it and nobody else sees it.
     * `radiusChunks` is how many 8-tile chunks it reaches past the middle one, each way, and `more` how many more on some sides.
     * With `cut`, the number of its floors, the player sees nothing beyond them or above, where the game's own copy is known to end; without
     * it the world lies there, empty.
     */
    z.strictObject({
        around: Tile,
        radiusChunks: z.int().min(0).max(3).optional(),
        more: MoreChunks.optional(),
        cut: z.int().min(1).max(4).optional(),
    }),
]);

export const Cutscene = z.strictObject({
    id: Name,
    stage: Stage,
    /** Where the player stands when the cutscene starts, and which way they face. */
    player: z.strictObject({ at: Tile.optional(), face: Direction.optional() }).optional(),
    actors: z.record(Name, ActorDeclaration).optional(),
    /** Words the chatbox shows from before the first fade until after the last, with nothing to click. Not with dialogue steps. */
    caption: z.string().min(1).max(80).optional(),
    /** What is taken off the player's screen from before the first fade until the last one lifts. */
    hides: z
        .strictObject({
            minimap: z.enum(['locked', 'black']).optional(),
            /** All side tabs, or all but these. */
            tabs: z.union([z.literal('all'), z.strictObject({ but: z.array(TabName).min(1) })]).optional(),
        })
        .optional(),
    /** Fade to black on the way in and out. On when absent; a cutscene that moves the player hides the move. */
    fade: z.boolean().optional(),
    /** How many ticks the screen has to go black, on the way in and out: the stage is set, and the player back, as they are over. */
    darkAfter: z.int().min(2).max(5).optional(),
    /**
     * How many ticks it stays dark once the player is back in their own place. Their minimap and tabs come back after it, with the light
     * and with what the quest has to follow (its scroll). None when absent.
     */
    darkWhenBack: z.int().min(1).max(5).optional(),
    /** Their minimap and tabs are there again as soon as they are, before that dark lifts. */
    dressedInTheDark: z.literal(true).optional(),
    /**
     * The player's own place comes back out of the dark afterwards, though the cutscene never went dark
     * before it. With `fade` it does so anyway.
     */
    lightens: z.boolean().optional(),
    steps: z.array(Step).min(1).max(400),
    /** How many ticks the cutscene runs; one past its last step when absent. */
    length: z.int().min(1).max(MAX_CUTSCENE_TICKS).optional(),
    /** Where the player is afterwards: back where they started, where the cutscene left them, or a tile. */
    end: z.union([z.literal('return'), z.literal('stay'), z.strictObject({ at: Tile })]).optional(),
});
export type Cutscene = z.infer<typeof Cutscene>;
export type ActorDeclaration = z.infer<typeof ActorDeclaration>;
export type DialogueLine = z.infer<typeof DialogueLine>;
