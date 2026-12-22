import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { WorldInstance } from '@engine/world/instances';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Curtains drawn open and shut where they hang, and left so for {@link CURTAIN_TICKS}: Lost City 377's loc_1528 and loc_1529
 * (misc_locs.rs2), without a sound or a word. The desert's tents have most of them, Varrock one.
 */
const SHUT = 1528;
const OPEN = 1529;
const CURTAIN_TICKS = 200;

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
    const curtain = { original: object, now: { ...object, objectId: object.objectId === SHUT ? OPEN : SHUT } };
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
            objectIds: [`rs:object/${SHUT}`, `rs:object/${OPEN}`],
            options: ['open', 'close'],
            walkTo: true,
            handler: draw,
        },
    ],
};
