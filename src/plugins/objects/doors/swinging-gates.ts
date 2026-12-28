import type { WorldInstance } from '@engine/world/instances';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { DOOR_SWING_TICKS, INVISIBLE_WALL } from './walk-through-door';

/** A pair of gates that swing open for whoever goes through them, and shut again: Shilo Village's two, and the one in Rashiliyia's tomb. */
type Leaf = Pick<LandscapeObject, 'objectId' | 'x' | 'y' | 'orientation'>;

/** A pair of gates: the shut leaves, and where the open ones stand. */
export interface Gate {
    shut: Leaf[];
    open: Leaf[];
}

const placed = (leaf: Leaf): LandscapeObject => ({ ...leaf, level: 0, type: 0 });

/** Which gates stand open, by instance, so that a second player does not open one again. */
const standingOpen = new WeakMap<WorldInstance, Set<Gate>>();

export const swing = async (instance: WorldInstance, gate: Gate): Promise<void> => {
    const { shut, open } = gate;
    const others = standingOpen.get(instance) ?? new Set<Gate>();
    if (others.has(gate)) {
        return;
    }
    standingOpen.set(instance, others.add(gate));
    const walls = shut.map(leaf => placed({ ...leaf, objectId: INVISIBLE_WALL }));
    shut.forEach(leaf => instance.hideGameObject(placed(leaf)));
    walls.forEach(wall => instance.spawnGameObject(wall));
    open.forEach(leaf => instance.spawnGameObject(placed(leaf)));
    await schedule(DOOR_SWING_TICKS);
    open.forEach(leaf => instance.despawnGameObject(placed(leaf)));
    // The walls first: on the gate's own tiles, removing them after would remove the gate too
    walls.forEach(wall => instance.despawnGameObject(wall));
    shut.forEach(leaf => instance.showGameObject(placed(leaf)));
    others.delete(gate);
};
