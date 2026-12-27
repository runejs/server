import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { showStage } from '@plugins/objects/staged-object';
import type { LandscapeObject } from '@runejs/filestore';
import { serverConfig } from '@server/game/game-server';
import { BLOW, STRONGEST, WHOLE, bears, canBeBuiltTo, repairState } from './strength';

/** Flamtaer, the temple north-east of Mort'ton: flamtaer_temple.rs2, and OSRS 1846, t7509 to 10440. There is one, for everybody. */
const WALL = 4068;
const CORNER = 4079;
export const ALTAR = { broken: 4092, sanctified: 4091, burning: 4090 } as const;
export const ALTAR_AT = new Position(3506, 3316, 0);
/** Where shades that want at it make for (Lost City). */
export const SHADES_GO_TO = new Position(3502, 3318, 0);

/** Its fifteen pieces, in the order in which blows bring them down: round it from the way in, and the corners last. */
const PIECES: [x: number, y: number, foot: number][] = [
    [3505, 3314, WALL],
    [3504, 3315, WALL],
    [3504, 3316, WALL],
    [3504, 3317, WALL],
    [3505, 3318, WALL],
    [3506, 3318, WALL],
    [3507, 3318, WALL],
    [3508, 3317, WALL],
    [3508, 3316, WALL],
    [3508, 3315, WALL],
    [3507, 3314, WALL],
    [3504, 3314, CORNER],
    [3504, 3318, CORNER],
    [3508, 3318, CORNER],
    [3508, 3314, CORNER],
];
const steps = (foot: number, first: number, last: number): `rs:object/${number}`[] =>
    Array.from({ length: last - first + 1 }, (_, step) => `rs:object/${foot + first + step}` as const);
/** Every piece at every height. */
export const WALLS = [...steps(WALL, 0, WHOLE), ...steps(CORNER, 0, WHOLE)];

/** What is built stands as long as this if nothing befalls it, and a fire burns: Lost City's. */
const STANDS_FOR = 9000;
const BURNS_FOR = 99;

const DESTROYED = { sound: 'rs:sound/wall_destroy', heardWithin: 4 } as const;
/** The altar, whole: t9955 and t10198. */
const PUFF = { id: 188, height: 0, delay: 30 };
const MADE_WHOLE = [
    { sound: 'rs:sound/smokepuff', delay: 0 },
    { sound: 'rs:sound/place_stone', delay: 10 },
] as const;
const HEARD_AT_ALTAR = 3;

interface Temple {
    strength: number;
    /** How high each of {@link PIECES} stands. */
    heights: number[];
    altar: number;
}

const temples = new WeakMap<WorldInstance, Temple>();
export const templeIn = (instance: WorldInstance): Temple => {
    const temple = temples.get(instance) ?? { strength: 0, heights: PIECES.map(() => 0), altar: ALTAR.broken };
    temples.set(instance, temple);
    return temple;
};

/** What the map has there, which a replacement stands for. */
const ofTheMap = (instance: WorldInstance, objectId: number, at: Position): LandscapeObject | null =>
    instance.map?.covers(at)
        ? instance.map.objectAt(objectId, at)
        : activeWorld.chunkManager.getChunkForWorldPosition(at).getFilestoreLandscapeObject(objectId, at);

const showsAt = (instance: WorldInstance, base: number, at: Position, objectId: number, ticks: number): Promise<void> => {
    const object = ofTheMap(instance, base, at);
    return object ? showStage(instance, object, objectId, ticks) : Promise.resolve();
};

const setAltar = (instance: WorldInstance, altar: number): void => {
    const temple = templeIn(instance);
    temple.altar = altar;
    void showsAt(instance, ALTAR.broken, ALTAR_AT, altar, BURNS_FOR).then(() => {
        if (altar !== ALTAR.broken && temple.altar === altar) {
            temple.altar = ALTAR.broken;
        }
    });
};

const setHeight = (instance: WorldInstance, place: number, height: number): void => {
    const [x, y, foot] = PIECES[place];
    const temple = templeIn(instance);
    temple.heights[place] = height;
    void showsAt(instance, foot, new Position(x, y, 0), foot + height, STANDS_FOR);
};

export const placeOf = ({ x, y }: { x: number; y: number }): number => PIECES.findIndex(([atX, atY]) => atX === x && atY === y);
export const isWhole = (instance: WorldInstance): boolean => templeIn(instance).heights.every(height => height === WHOLE);
export const repairStateOf = (instance: WorldInstance): number => {
    const { strength, heights } = templeIn(instance);
    return repairState(strength, heights.filter(height => height === WHOLE).length);
};
export const stands = (instance: WorldInstance): boolean => templeIn(instance).strength > 0;

/** A builder has spent so much on a piece: the temple is the stronger for it, and the piece a step higher if it can be. Says whether it is. */
export const isBuilt = (instance: WorldInstance, place: number, spent: number): boolean => {
    const temple = templeIn(instance);
    const hands = Math.max(1, Math.floor(serverConfig?.templeBuilderHands ?? 1));
    temple.strength = Math.min(STRONGEST, temple.strength + spent * hands);
    const height = Math.min(temple.heights[place] + hands, canBeBuiltTo(temple.strength));
    if (height <= temple.heights[place]) {
        return false;
    }
    setHeight(instance, place, height);
    return true;
};

/** The altar rises when the last of the walls is whole; says whether it does. */
export const sanctifies = (instance: WorldInstance): boolean => {
    if (templeIn(instance).altar !== ALTAR.broken || !isWhole(instance)) {
        return false;
    }
    setAltar(instance, ALTAR.sanctified);
    instance.playGraphic(ALTAR_AT, PUFF.id, PUFF.height, PUFF.delay);
    for (const { sound, delay } of MADE_WHOLE) {
        activeWorld.playLocationSound(ALTAR_AT, instance.instanceId, sound, 1, HEARD_AT_ALTAR, HEARD_AT_ALTAR, delay);
    }
    return true;
};

export const lights = (instance: WorldInstance): void => setAltar(instance, ALTAR.burning);

/** A shade strikes at the temple, and what it no longer bears comes down a step: one piece at a blow. */
export const isStruck = (instance: WorldInstance): void => {
    const temple = templeIn(instance);
    temple.strength = Math.max(0, temple.strength - BLOW);
    const borne = bears(temple.strength);
    const place = temple.heights.findIndex(height => height > borne);
    if (place === -1) {
        return;
    }
    const height = temple.heights[place] - 1;
    setHeight(instance, place, height);
    activeWorld.playLocationSound(ALTAR_AT, instance.instanceId, DESTROYED.sound, 1, DESTROYED.heardWithin, DESTROYED.heardWithin);
    if (height === WHOLE - 1 && temple.altar !== ALTAR.broken) {
        setAltar(instance, ALTAR.broken);
    }
};

/** A shade strikes from within three tiles of a piece (Lost City). */
const REACH = 3;
export const isInReach = ({ x, y, level }: Position): boolean =>
    level === ALTAR_AT.level && PIECES.some(([atX, atY]) => Math.max(Math.abs(atX - x), Math.abs(atY - y)) <= REACH);
