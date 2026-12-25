import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { WorldInstance } from '@engine/world/instances';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Curtains drawn open and shut where they hang, and left so for {@link CURTAIN_TICKS}: Lost City 377's loc_1528 and loc_1529
 * (misc_locs.rs2), without a sound or a word. The desert's tents have most of them, Varrock one. Rellekka's fur doors
 * (viking_fur_door) are the same.
 */
const PAIRS: [shut: number, open: number][] = [
    [1528, 1529],
    [4250, 4251],
];
const OTHER_WAY = new Map(PAIRS.flatMap(([shut, open]) => [[shut, open] as const, [open, shut] as const]));
const CURTAIN_TICKS = standsFor(200);

/** The curtains not as the map has them, by their tile and side. */
const drawn = new Map<string, { original: LandscapeObject; now: LandscapeObject }>();

const keyOf = (instance: WorldInstance, { x, y, level, orientation }: LandscapeObject): string =>
    `${instance.instanceId}:${x},${y},${level}:${orientation}`;

const drawBack = (instance: WorldInstance, key: string): void => {
    const curtain = drawn.get(key);
    if (!curtain) {
        return;
    }
    drawn.delete(key);
    // The drawn one first: on the map's own tile and side, removing it after would remove the map's too
    instance.despawnGameObject(curtain.now);
    instance.showGameObject(curtain.original);
};

const draw: objectInteractionActionHandler = async ({ player, object, cacheOriginal }) => {
    const { instance } = player;
    const key = keyOf(instance, object);
    if (!cacheOriginal) {
        drawBack(instance, key);
        return;
    }
    const curtain = { original: object, now: { ...object, objectId: OTHER_WAY.get(object.objectId)! } };
    drawn.set(key, curtain);
    instance.hideGameObject(object);
    instance.spawnGameObject(curtain.now);
    await schedule(CURTAIN_TICKS);
    if (drawn.get(key) === curtain) {
        drawBack(instance, key);
    }
};

export default {
    pluginId: 'rs:curtains',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [...OTHER_WAY.keys()].map(id => `rs:object/${id}`),
            options: ['open', 'close'],
            walkTo: true,
            handler: draw,
        },
    ],
};
