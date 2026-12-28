import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isDying } from '@plugins/combat/core/combat-state';
import { pick } from '../by-itself';

/**
 * What cows, ducks and toads do and say by themselves, each at its own rhythm, evenly spread. A cow or calf bends down to the grass every 70 to 89
 * ticks, and two times in three she moos in the same tick, whatever she did the time before (OSRS, 2,441 times in 64 recordings: 1,624 with the
 * word and its sound). 336 of a duck's 369 waits lie from 50 to 99 (67 recordings; the longer ones have one between that was not seen). A duckling answers its mother two ticks after she asks. The sounds are in the 435 cache; Lost City 289 and 377 have the
 * same words. A swamp toad says one of two things, as often the one as the other (Lost City 289's swamp_toad.rs2, by 116 recorded waits
 * of 75 to 99; seven heard in OSRS 1694). A sheep's bleat is with its wool, in sheep-plugin.plugin.ts.
 *
 * The cow's movement is the 435's own `cow_graze`, for her skeleton; OSRS plays `cow_update_graze` for a cow drawn later. She stood with it before:
 * `cow_ready` has the bending in it, and the 435's cow stands with `cow_just_ready`, which is without.
 *
 * UNVERIFIED (SQ-10): that the rhythms were these in 2006. A film of 2006 with cows or ducks in it would settle them.
 */
interface Cry {
    says: string;
    sound: number;
    /** How many tiles away it is heard. */
    heard: number;
}
const QUACK: Cry = { says: 'Quack!', sound: 413, heard: 5 };
const CALLS_DUCKLINGS: Cry = { ...QUACK, says: 'Quack?' };
const EEP: Cry = { says: 'Eep!', sound: 412, heard: 5 };
const MOO: Cry = { says: 'Moo', sound: 3044, heard: 10 };
const CROAKS: Cry[] = ['Croak', 'Ribbit'].map(says => ({ says, sound: 1458, heard: 5 }));

const DUCK_WAITS = [50, 99] as const;
const COW_WAITS = [70, 89] as const;
const COW_GRAZES = 1735;
const MOOS = { times: 2, of: 3 } as const;
const TOAD_WAITS = [75, 99] as const;

const DUCKS = ['rs:duck', 'rs:duck:45'];
const MOTHER = 'rs:duck:45';
const DUCKLING = 'rs:duckling';
const COWS = ['rs:cow', 'rs:cow:397', 'rs:cow:1767', 'rs:cow:3309', 'rs:cow_calf', 'rs:cow_calf:1768', 'rs:cow_calf:2310'];

const cries = (npc: Npc, { says, sound, heard }: Cry): void => {
    npc.say(says);
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, sound, 1, heard, heard);
};

const grazes = (cow: Npc): void => {
    // A blow she strikes or takes in this tick is shown in its place
    if (cow.updateFlags.animation === null) {
        cow.playAnimation(COW_GRAZES);
    }
    if (randomBetween(1, MOOS.of) <= MOOS.times) {
        cries(cow, MOO);
    }
};

/** Waits on the animal's own queue, so that it ends with the animal; and may wait while nobody is near. */
const waits = (npc: Npc, ticks: number): Promise<void> => npc.tickQueue.requestTicks({ ticks, pausable: true });

const byItself =
    ([least, most]: readonly [number, number], comes: (npc: Npc) => void | Promise<void>): npcInitActionHandler =>
    async ({ npc }) => {
        try {
            for (;;) {
                await waits(npc, randomBetween(least, most));
                if (!isDying(npc)) {
                    await comes(npc);
                }
            }
        } catch {
            // The animal is gone
        }
    };

const MOTHER_WITHIN = 10;
const ANSWERS_AFTER = 2;

/** Its mother asks after a duckling, and it answers. */
const answersMother = async (duckling: Npc): Promise<void> => {
    const mother = activeWorld
        // The side of the square they are looked for in
        .findNearbyNpcs(duckling.position, MOTHER_WITHIN * 2 + 1, duckling.instance.instanceId)
        .find(npc => npc.key === MOTHER && !isDying(npc));
    if (!mother) {
        return;
    }
    cries(mother, CALLS_DUCKLINGS);
    await waits(duckling, ANSWERS_AFTER);
    if (!isDying(duckling)) {
        cries(duckling, EEP);
    }
};

export default {
    pluginId: 'rs:animal_cries',
    hooks: [
        { type: 'npc_init', npcs: DUCKS, handler: byItself(DUCK_WAITS, duck => cries(duck, QUACK)) },
        { type: 'npc_init', npcs: DUCKLING, handler: byItself(DUCK_WAITS, answersMother) },
        { type: 'npc_init', npcs: COWS, handler: byItself(COW_WAITS, grazes) },
        { type: 'npc_init', npcs: 'rs:swamp_toad', handler: byItself(TOAD_WAITS, toad => cries(toad, pick(CROAKS))) },
    ],
} as ContentPlugin;
