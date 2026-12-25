import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';

/** Fishing spots that have turned into something else for a while, and what they were. */
const were = new WeakMap<Npc, string>();

/** What a spot is fished as, though it has turned into something else. */
export const whatItWas = (spot: Npc): string | undefined => were.get(spot);

/**
 * Turns a fishing spot into another NPC for so many ticks, on the world's clock: it is itself again whether or not anyone stays to
 * see it. False when it is something else already.
 */
export const turnSpot = (spot: Npc, into: string, ticks: number): boolean => {
    if (were.has(spot)) {
        return false;
    }
    const was = spot.key;
    were.set(spot, was);
    spot.changeType(into);
    void activeWorld.ticks(ticks).then(() => {
        were.delete(spot);
        if (spot.exists) {
            spot.changeType(was);
        }
    });
    return true;
};
