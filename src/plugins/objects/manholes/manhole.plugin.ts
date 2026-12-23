import { objectNumber } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Manholes, as 2004Scape's manholes.rs2 has them: Open pulls the cover off, leaving the open manhole and its cover
 * beside it (a tile south, turned as the manhole is) for {@link MANHOLE_OPEN_TICKS}; Close puts the cover back;
 * Climb down drops the player into the sewer below where they stand. None of them waits the arrive delay, so each
 * answers the tick after the player's last step, as live OSRS climbs down Varrock's manhole (+1 in 6 of 6).
 *
 * The landing is 2004Scape's, the player's own tile 6400 north, not OSRS's: OSRS lands on its sewer ladder's tile,
 * which the 435 cache's ladder (1755) stands solid on.
 */
const MANHOLE_CLOSED = 'rs:object/881';
const MANHOLE_OPEN = 'rs:object/882';
const MANHOLE_COVER = 'rs:object/883';

/** How long a manhole stays open, and its cover off, before the map has it closed again (2004Scape's 400). */
export const MANHOLE_OPEN_TICKS = standsFor(400);

/** coffin_open, the cover scraping off (2004Scape's sound; the id is the cache's, as OSRS numbers it). */
const COVER_OFF_SOUND = 54;

/** The sewers lie 6400 tiles north of the streets above them. */
const SEWER_OFFSET = 6400;

/** A manhole with its open form and its cover, and what is said and heard. */
export interface ManholeKind {
    closed: string;
    open: string;
    cover: string;
    ticks: number;
    opened?: { line: string; sound: number };
    closedLine?: string;
}

const SEWERS: ManholeKind = {
    closed: MANHOLE_CLOSED,
    open: MANHOLE_OPEN,
    cover: MANHOLE_COVER,
    ticks: MANHOLE_OPEN_TICKS,
    opened: { line: 'You pull back the cover from over the manhole.', sound: COVER_OFF_SOUND },
    closedLine: 'You place the cover back over the manhole.',
};

interface Opened {
    /** The latest opening, so that only its timer closes the manhole. */
    opening: number;
    original: LandscapeObject;
    open: LandscapeObject;
    cover: LandscapeObject;
}

/** Each manhole that stands open, by the tile the map has it on. */
const opened = new Map<string, Opened>();
let lastOpening = 0;

const keyOf = (instance: WorldInstance, x: number, y: number, level: number): string => `${instance.instanceId}:${x},${y},${level}`;

const close = (instance: WorldInstance, key: string): void => {
    const manhole = opened.get(key);
    if (!manhole) {
        return;
    }
    opened.delete(key);
    instance.despawnGameObject(manhole.cover);
    // The open manhole first: on the closed one's tile and slot, removing it after would remove the closed one too
    instance.despawnGameObject(manhole.open);
    instance.showGameObject(manhole.original);
};

/** Takes the cover off a manhole of the map's, for its while, unless it is off already. */
export const uncover = async (instance: WorldInstance, object: LandscapeObject, kind: ManholeKind): Promise<void> => {
    const key = keyOf(instance, object.x, object.y, object.level);
    if (opened.has(key)) {
        return;
    }
    const manhole = {
        opening: ++lastOpening,
        original: object,
        open: { ...object, objectId: objectNumber(kind.open)! },
        cover: { ...object, objectId: objectNumber(kind.cover)!, y: object.y - 1 },
    };
    opened.set(key, manhole);
    instance.hideGameObject(object);
    instance.spawnGameObject(manhole.open);
    instance.spawnGameObject(manhole.cover);

    await schedule(kind.ticks);
    if (opened.get(key)?.opening === manhole.opening) {
        close(instance, key);
    }
};

/** The clicks that open a manhole and put its cover back. */
export const coverHooks = (kind: ManholeKind) => {
    const open: objectInteractionActionHandler = ({ player, object, cacheOriginal }) => {
        if (!cacheOriginal || opened.has(keyOf(player.instance, object.x, object.y, object.level))) {
            return;
        }
        if (kind.opened) {
            player.sendMessage(kind.opened.line);
            player.playSound(kind.opened.sound);
        }
        void uncover(player.instance, object, kind);
    };
    const closeCover: objectInteractionActionHandler = ({ player, object }) => {
        if (kind.closedLine) {
            player.sendMessage(kind.closedLine);
        }
        const { instance } = player;
        const key = keyOf(instance, object.x, object.y + 1, object.level);
        if (opened.has(key)) {
            close(instance, key);
        } else {
            instance.despawnGameObject(object);
        }
    };
    return [
        { type: 'object_interaction', objectIds: kind.closed, options: 'open', walkTo: true, handler: open },
        { type: 'object_interaction', objectIds: kind.cover, options: 'close', walkTo: true, handler: closeCover },
    ];
};

const climbDown: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You climb down through the manhole.');
    const { x, y, level } = player.position;
    player.teleport(new Position(x, y + SEWER_OFFSET, level));
};

export default {
    pluginId: 'rs:manholes',
    hooks: [
        ...coverHooks(SEWERS),
        { type: 'object_interaction', objectIds: MANHOLE_OPEN, options: 'climb down', walkTo: true, handler: climbDown },
    ],
};
