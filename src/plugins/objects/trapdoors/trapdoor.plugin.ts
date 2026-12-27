import { objectNumber } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Trapdoors, as 2004Scape's trapdoors.rs2 has them: Open swings the trapdoor open for {@link TRAPDOOR_OPEN_TICKS},
 * Close shuts it, and Climb-down takes the player into the dungeon below where they stand, the tick after they bend
 * to it. None waits the arrive delay: each answers the tick after the player's last step, as live OSRS opens a
 * trapdoor (+1). Edgeville's, over the dungeon, is one.
 *
 * Only the plain trapdoor has a script in 2004Scape; the quests' trapdoors are their quests' to give.
 */
const TRAPDOOR = 'rs:object/1568';
const TRAPDOOR_OPEN = 'rs:object/1570';
/** The Asgarnian Ice Dungeon's, south of Port Sarim: always open, and the same line (Lost City 377's loc_9472). */
const ICE_DUNGEON = 'rs:object/9472';
/** The Dwarven Mine's, in the dwarves' camp south of Ice Mountain (fai_dwarf_trapdoor_down): always open too. */
const DWARVEN_MINE = 'rs:object/11867';

/** Lumbridge Castle's, to the cellar: the bend two ticks after the player gets there, as recorded (cap1723 t8453 to t8456). */
const CASTLE = 'rs:object/14879';
const CASTLE_OPEN = 'rs:object/14880';
/** The two to Draynor's sewers (vampire_trap1 and 2). The one by the bank comes out beside its ladder, from every side. */
const SEWER = 'rs:object/6434';
const SEWER_OPEN = 'rs:object/6435';
const SEWER_LADDER = 'rs:object/6436';
/** Where one comes out beside that ladder (OSRS's, the Shortest Path data). */
const OUT_BY_THE_BANK = new Position(3118, 3243, 0);
/**
 * phasmatys_brewery_trapdoor, behind the bar of the Green Ghost in Port Phasmatys.
 * UNVERIFIED (MR-92): that it opens, shuts and is climbed as the plain one is. Nobody climbs down it in any recording; one who does would settle it.
 */
const BREWERY = 'rs:object/7434';
const BREWERY_OPEN = 'rs:object/7435';

/** The trapdoors that do not lead straight down: where each is, and the tile beside its ladder below. */
const LANDINGS: { at: { x: number; y: number }; below: Position }[] = [
    // Draynor's sewer by the bank
    { at: { x: 3118, y: 3244 }, below: new Position(3118, 9644, 0) },
    // Port Phasmatys' brewery: the one side from which its ladder is climbed, by the cache
    { at: { x: 3681, y: 3498 }, below: new Position(3682, 9961, 0) },
];
/** human_reachforladder. */
const CLIMB_UP_ANIMATION = 828;

/** How long a trapdoor stays open before the map has it shut again (2004Scape's 500). */
export const TRAPDOOR_OPEN_TICKS = standsFor(500);

/** human_pickupfloor, the player bending down to climb in. */
const CLIMB_DOWN_ANIMATION = 827;
/** The bend takes a tick (p_delay(0)) before the player drops through. */
const CLIMB_TICKS = 1;
/** From the bend to a trapdoor that has one, to its swinging. */
const SWING_TICKS = 1;

/** The dungeons lie 6400 tiles north of the land above them. */
const DUNGEON_OFFSET = 6400;

interface Opened {
    /** The latest opening, so that only its timer shuts the trapdoor. */
    opening: number;
    original: LandscapeObject;
    open: LandscapeObject;
}

/** Each trapdoor that stands open, by its tile. */
const opened = new Map<string, Opened>();
let lastOpening = 0;

const keyOf = (instance: WorldInstance, object: LandscapeObject): string =>
    `${instance.instanceId}:${object.x},${object.y},${object.level}`;

const shut = (instance: WorldInstance, key: string): void => {
    const trapdoor = opened.get(key);
    if (!trapdoor) {
        return;
    }
    opened.delete(key);
    // The open trapdoor first: on the shut one's tile and slot, removing it after would remove the shut one too
    instance.despawnGameObject(trapdoor.open);
    instance.showGameObject(trapdoor.original);
};

/** The sound, and for a trapdoor with an animation the bend to it: a tick once the player stands still, before it swings. */
const bendTo = async (player: Player, sound: number, animation?: number, arriveDelay?: () => Promise<void>): Promise<void> => {
    if (animation === undefined) {
        player.playSound(sound);
        return;
    }
    await arriveDelay?.();
    player.playAnimation(animation);
    player.playSound(sound);
    await player.delayManager.applyDelay(SWING_TICKS);
};

/**
 * Open for a trapdoor: the open one swapped in for {@link TRAPDOOR_OPEN_TICKS}, unless shut before, with its line and
 * its sound. The plain trapdoor's and others' (the Werewolf course's) share it, each with its own open id, line and sound, and
 * some with an animation: the player bends to it once the line is said, and it swings the tick after (OSRS 376 t6277 to
 * t6280).
 */
export const openTrapdoor =
    (openId: string, sound: number, animation?: number, line = 'The trapdoor opens...'): objectInteractionActionHandler =>
    async ({ player, object, cacheOriginal, arriveDelay }) => {
        const instance = player.instance;
        const key = keyOf(instance, object);
        if (!cacheOriginal || opened.has(key)) {
            return;
        }
        player.sendMessage(line);
        await bendTo(player, sound, animation, arriveDelay);
        // Somebody else's may have swung it meanwhile
        if (opened.has(key)) {
            return;
        }
        const trapdoor = { opening: ++lastOpening, original: object, open: { ...object, objectId: objectNumber(openId)! } };
        opened.set(key, trapdoor);
        instance.hideGameObject(object);
        instance.spawnGameObject(trapdoor.open);

        await schedule(TRAPDOOR_OPEN_TICKS);
        if (opened.get(key)?.opening === trapdoor.opening) {
            shut(instance, key);
        }
    };

/** Close for an open trapdoor: shut again at once, with its line and its sound. */
export const closeTrapdoor =
    (sound: number, animation?: number): objectInteractionActionHandler =>
    async ({ player, object, arriveDelay }) => {
        player.sendMessage('You close the trapdoor.');
        await bendTo(player, sound, animation, arriveDelay);
        shut(player.instance, keyOf(player.instance, object));
    };

const climbDown: objectInteractionActionHandler = async ({ player, object }) => {
    player.sendMessage('You climb down through the trapdoor...');
    player.playAnimation(CLIMB_DOWN_ANIMATION);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    const landing = LANDINGS.find(({ at }) => at.x === object.x && at.y === object.y);
    if (landing) {
        player.teleport(landing.below.copy());
        return;
    }
    const { x, y, level } = player.position;
    player.teleport(new Position(x, y + DUNGEON_OFFSET, level));
};

const climbOut: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(CLIMB_UP_ANIMATION);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    // As one is up (OSRS 321 t3965, t4097)
    player.sendMessage('You climb up the ladder.');
    player.teleport(OUT_BY_THE_BANK.copy());
};

/** How Draynor's two are opened: the line, the hand to it with trapdoor_open, and it swings the tick after (OSRS 321 t3159 to t3161, 1843 t5235). */
const SEWER_OPENS = openTrapdoor(SEWER_OPEN, 91, 536, 'You open the trapdoor.');

/** A trapdoor's three clicks, for one that shuts as the plain one does, and opens so unless told otherwise. */
const trapdoor = (shutId: string, openId: string, scriptArriveDelay = false, opens = openTrapdoor(openId, soundIds.openDoor)) => [
    { type: 'object_interaction', objectIds: shutId, options: 'open', walkTo: true, handler: opens },
    { type: 'object_interaction', objectIds: openId, options: 'climb-down', walkTo: true, scriptArriveDelay, handler: climbDown },
    { type: 'object_interaction', objectIds: openId, options: 'close', walkTo: true, handler: closeTrapdoor(soundIds.closeDoor) },
];

export default {
    pluginId: 'rs:trapdoors',
    hooks: [
        ...trapdoor(TRAPDOOR, TRAPDOOR_OPEN),
        ...trapdoor(CASTLE, CASTLE_OPEN, true),
        ...trapdoor(SEWER, SEWER_OPEN, false, SEWER_OPENS),
        ...trapdoor(BREWERY, BREWERY_OPEN),
        { type: 'object_interaction', objectIds: [ICE_DUNGEON, DWARVEN_MINE], options: 'climb-down', walkTo: true, handler: climbDown },
        {
            type: 'object_interaction',
            objectIds: SEWER_LADDER,
            options: 'climb-up',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbOut,
        },
    ],
};
