import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findObject } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { DOOR_RESET_TICKS } from './door.plugin';
import { swingDoubleDoor } from './double-door.plugin';
import { onDoorAxis, walkThroughDoubleDoor } from './walk-through-door';

/**
 * The Slayer Tower's great doors, as OSRS records them opened (cap1044 t113-114): both leaves swing in with bigdoor_open,
 * and the two gargoyle statues beside them open their wings (5116 to 5117, whose own animations those are), each with
 * slayerdoors.
 */
const LEFT_LEAF = { shut: 4487, open: 4491 };
const RIGHT_LEAF = { shut: 4490, open: 4492 };
/** The arch over each leaf offers Open as well: it opens the leaf below. */
const ARCHES: Record<number, number> = { 4488: LEFT_LEAF.shut, 4489: RIGHT_LEAF.shut };

const STATUES = [
    [3426, 3534],
    [3430, 3534],
];
const STATUE = { shut: 5116, open: 5117 };
const StatueSound = { OPEN: 2717, CLOSE: 2718 } as const;

const statue = (objectId: number, [x, y]: number[]): LandscapeObject => ({ objectId, x, y, level: 0, type: 10, orientation: 2 });

/** Each instance's latest opening, so that only its own timer folds the wings again. */
const openings = new WeakMap<WorldInstance, number>();

const openStatues = (instance: WorldInstance): void => {
    const opening = (openings.get(instance) ?? 0) + 1;
    openings.set(instance, opening);
    for (const at of STATUES) {
        instance.hideGameObject(statue(STATUE.shut, at));
        instance.spawnGameObject(statue(STATUE.open, at));
    }
    // The doors shut themselves then (swingDoor), and the statues with them
    void activeWorld.ticks(DOOR_RESET_TICKS).then(() => {
        if (openings.get(instance) === opening) {
            shutStatues(instance);
        }
    });
};

const shutStatues = (instance: WorldInstance): void => {
    openings.set(instance, (openings.get(instance) ?? 0) + 1);
    for (const at of STATUES) {
        // In this order: they share a tile, and the client takes away whatever stands there
        instance.despawnGameObject(statue(STATUE.open, at));
        instance.showGameObject(statue(STATUE.shut, at));
    }
};

/** A leaf clicked: the double doors' plugin swings it; its statues move with it. */
const moveStatues = ({ player, object }: ObjectInteractionAction): void => {
    const opening = object.objectId === LEFT_LEAF.shut || object.objectId === RIGHT_LEAF.shut;
    if (opening) {
        openStatues(player.instance);
    } else {
        // UNVERIFIED (CW-19): not recorded; the sound is named for it. A recording of the doors shut would settle it.
        shutStatues(player.instance);
    }
    for (const _ of STATUES) {
        player.playSound(opening ? StatueSound.OPEN : StatueSound.CLOSE);
    }
};

/** An arch clicked: the leaf below it, unless that stands open already. */
const openBelowArch = (details: ObjectInteractionAction): void => {
    const { player, object } = details;
    const leafId = ARCHES[object.objectId];
    const { object: leaf, cacheOriginal } = activeWorld.findObjectAtLocation(
        player,
        leafId,
        new Position(object.x, object.y, object.level),
    );
    if (!leaf) {
        return;
    }
    const below = { ...details, object: leaf, objectConfig: findObject(leafId)!, cacheOriginal };
    void swingDoubleDoor(below);
    moveStatues(below);
};

/**
 * The pair on the first floor, between the two staircases: it lets the player through and shuts behind them, heard as the great
 * doors are (OSRS cap1142 t41, cap552 t13549, cap75 t25737, cap4101 with both leaves; research/WAYS-2006.md).
 */
const UPSTAIRS = { left: 10527, right: 10529, leftOpen: 10528, rightOpen: 10530 };
const UPSTAIRS_SOUND = 'rs:sound/bigdoor_open';
const goThrough = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    await walkThroughDoubleDoor(player, object, UPSTAIRS, onDoorAxis(player, object), UPSTAIRS_SOUND);
};

const hook = (ids: (number | string)[], options: string | string[], handler: (action: ObjectInteractionAction) => void) => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:slayer_tower_doors',
    hooks: [
        hook([LEFT_LEAF.shut, RIGHT_LEAF.shut, LEFT_LEAF.open, RIGHT_LEAF.open], ['open', 'close'], moveStatues),
        hook(Object.keys(ARCHES), 'open', openBelowArch),
        hook([UPSTAIRS.left, UPSTAIRS.right], 'open', goThrough),
    ],
};
