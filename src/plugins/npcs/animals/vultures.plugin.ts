import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { inCombat, isDying } from '@plugins/combat/core/combat-state';

/**
 * The desert's vultures take to the air and land again: the movement, and a tick later the bird as the cache has it in the other state
 * (OSRS 1768 t9419, 1858 t9056, 1862 t176 up; 331 t1100 and t1242, 1757 t21333 down).
 *
 * UNVERIFIED (SQ-12): how long each lasts. Watched for 1,170 ticks on the ground vultures went up three times, and for 346 in the air
 * came down three times: some 330 ticks and 100 are used, each decided every tenth tick; and that one in a fight stays down. More recorded
 * vultures would settle it.
 */
const STANDING = 'rs:vulture:3675';
const FLYING = 'rs:vulture:3676';
const TAKES_OFF = { id: 2022, delay: 0 };
const LANDS = { id: 2023, delay: 1 };

const LOOKS_EVERY = 10;
const UP_ONE_IN = 33;
const DOWN_ONE_IN = 10;

const waits = (npc: Npc, ticks: number): Promise<void> => npc.tickQueue.requestTicks({ ticks, pausable: true });

const upAndDown: npcInitActionHandler = async ({ npc }) => {
    let isFlying = false;
    try {
        for (;;) {
            await waits(npc, LOOKS_EVERY);
            const isTime = randomBetween(1, isFlying ? DOWN_ONE_IN : UP_ONE_IN) === 1;
            if (!isTime || isDying(npc) || (!isFlying && inCombat(npc))) {
                continue;
            }
            npc.playAnimation(isFlying ? LANDS : TAKES_OFF);
            await waits(npc, 1);
            isFlying = !isFlying;
            npc.transformInto(isFlying ? FLYING : STANDING);
        }
    } catch {
        // The bird is gone
    }
};

export default {
    pluginId: 'rs:vultures',
    hooks: [{ type: 'npc_init', npcs: STANDING, handler: upAndDown }],
} as ContentPlugin;
