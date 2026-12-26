import type { WorldInstance } from '@engine/world/instances';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

/** What stands on a tile whose object goes through stages: the map's own, and what is shown for it now. */
interface Stage {
    original: LandscapeObject;
    shown: LandscapeObject;
}

const stages = new WeakMap<WorldInstance, Map<string, Stage>>();

const tileOf = ({ x, y, level, type }: LandscapeObject): string => `${x},${y},${level},${type}`;

/**
 * The game's `loc_change` on an object that may be a stage already (a limestone rock with two pieces left, a pineapple
 * plant with three): the next stage is shown for so many ticks, and then the map's own object again, however many stages
 * there were. A later change starts the wait afresh. `replaceGameObject` puts back the stage it replaced, on a timer of its
 * own for each.
 */
export const showStage = async (instance: WorldInstance, object: LandscapeObject, objectId: number, ticks: number): Promise<void> => {
    const tiles = stages.get(instance) ?? new Map<string, Stage>();
    stages.set(instance, tiles);
    const before = tiles.get(tileOf(object)) ?? { original: object, shown: object };
    const { original } = before;
    if (objectId === original.objectId) {
        // Back to what the map has (a lever let down again): that itself, as a copy of a hidden object answers no click
        if (before.shown !== original) {
            instance.despawnGameObject(before.shown);
            instance.showGameObject(original);
            tiles.set(tileOf(object), { original, shown: original });
        }
        return;
    }
    if (before.shown === original) {
        instance.hideGameObject(original);
    } else {
        instance.despawnGameObject(before.shown);
    }
    const shown = {
        objectId,
        x: original.x,
        y: original.y,
        level: original.level,
        type: original.type,
        orientation: original.orientation,
    } as LandscapeObject;
    instance.spawnGameObject(shown);
    const stage: Stage = { original, shown };
    tiles.set(tileOf(object), stage);

    await schedule(ticks);
    if (tiles.get(tileOf(object)) === stage) {
        instance.despawnGameObject(shown);
        instance.showGameObject(original);
        // Kept, so that whoever still works on the last stage finds it gone
        tiles.set(tileOf(object), { original, shown: original });
    }
};

/** Whether this stage is the one that stands there now; true of an object that never went through any. */
export const stageStillThere = (instance: WorldInstance, object: LandscapeObject): boolean => {
    const stage = stages.get(instance)?.get(tileOf(object));
    return !stage || stage.shown.objectId === object.objectId;
};
