import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { hurt } from '@plugins/skills/agility/obstacles';

/**
 * The deadly green mist of Shilo Village: four times out of one tile, four ticks apart, with its sound, as recorded at the village's gate (OSRS 552
 * t14890, 1835 t924, 1858 t31610, 1885 t23111). Whom it hurts, and how much, is Lost City 377's (`zq_greenmist`) and both wikis'.
 */
const MIST = { id: 184, height: 124, delay: 3 };
export const SWAMP_GAS = 'rs:sound/swamp_gas';
const TIMES = 4;
const APART = 4;
/** The side of the square it fills: its own tile and those beside it. */
const FILLS = 3;
/** Recorded so 41 times of 41, in seven recordings. */
const HEARD_WITHIN = 10;

export const mistRises = async (instance: WorldInstance, at: Position): Promise<void> => {
    for (let time = 0; time < TIMES; time++) {
        if (time > 0) {
            await schedule(APART);
        }
        instance.playGraphic(at.copy(), MIST.id, MIST.height, MIST.delay);
        activeWorld.playLocationSound(at, instance.instanceId, SWAMP_GAS, 1, HEARD_WITHIN, HEARD_WITHIN);
        for (const player of activeWorld.findNearbyPlayers(at, FILLS, instance.instanceId)) {
            if (isDying(player)) {
                continue;
            }
            if (time === 0) {
                player.sendMessage('A green thick mist rises from the ground and starts choking you.');
            }
            hurt(player, randomBetween(2, 3));
        }
    }
};
