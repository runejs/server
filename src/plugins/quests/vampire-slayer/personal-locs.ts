import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * A loc of the map shown to one player in other forms, through their personal instance: the cupboard opened, the
 * coffin's lid lifting. Each change replaces the last and cancels any timed change still to come, so a cupboard shut
 * by hand is not shut again by the timer of an earlier opening.
 */
interface Shown {
    // The form spawned in place of the map's loc, if any
    spawned: LandscapeObject | null;
    // Whether the map's loc is hidden
    hidden: boolean;
    // Bumped by every change: a timed change made before the latest one does nothing
    change: number;
}

const shownTo = new WeakMap<Player, Map<string, Shown>>();

const stateOf = (player: Player, original: LandscapeObject): Shown => {
    let byLoc = shownTo.get(player);
    if (!byLoc) {
        byLoc = new Map();
        shownTo.set(player, byLoc);
    }
    const key = `${original.x},${original.y},${original.level}`;
    let shown = byLoc.get(key);
    if (!shown) {
        shown = { spawned: null, hidden: false, change: 0 };
        byLoc.set(key, shown);
    }
    return shown;
};

/**
 * Shows the player `original` (a loc of the map) as `objectId` instead: as itself again when it is its own id, and as
 * nothing at all for null. With `ticks`, it goes back to itself after that long, unless something changed it since.
 */
export const showLocAs = (player: Player, original: LandscapeObject, objectId: number | null, ticks?: number): void => {
    const instance = player.personalInstance;
    const shown = stateOf(player, original);
    if (shown.spawned) {
        instance.despawnGameObject(shown.spawned);
        shown.spawned = null;
    }
    if (objectId === original.objectId) {
        if (shown.hidden) {
            instance.showGameObject(original);
            shown.hidden = false;
        }
    } else {
        if (!shown.hidden) {
            instance.hideGameObject(original);
            shown.hidden = true;
        }
        if (objectId !== null) {
            shown.spawned = { ...original, objectId } as LandscapeObject;
            instance.spawnGameObject(shown.spawned);
        }
    }
    const change = ++shown.change;
    if (ticks !== undefined) {
        void activeWorld.ticks(ticks).then(() => {
            if (shown.change === change) {
                showLocAs(player, original, original.objectId);
            }
        });
    }
};

/** The form the player sees `original` in: its own id, another, or null when it is hidden. */
export const locShownAs = (player: Player, original: LandscapeObject): number | null => {
    const shown = stateOf(player, original);
    return shown.spawned?.objectId ?? (shown.hidden ? null : original.objectId);
};
