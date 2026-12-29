import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { SMOKE_SOUND, puffOfSmoke } from '@plugins/random-events/core/smoke';

/** Smoke on the ground, as this quest has it throughout (Lost City 377); the random events' hangs at the head. */
export const groundSmoke = (instance: WorldInstance, at: Position): void => puffOfSmoke(instance, at, 5);

/** Rashiliyia's undead ones, one to three of them, who come for a player out of a puff of smoke: Lost City 377's `random_undead_one`. */
export const UNDEAD = ['rs:undead_one', 'rs:undead_one:503', 'rs:undead_one:504', 'rs:undead_one:505'];
const MOST_UNDEAD = 3;
const COME_WITHIN = 4;
/** One of the first four in five; the fifth says nothing. */
const CRIES = [
    'You cannot escape me, prepare to die.',
    'Prepare to go to the other side!',
    'Soon you will be undead!',
    'Rahhhhh! OOoohhhhhh!',
];
const oneOf = <T>(all: readonly T[], outOf = all.length): T | undefined => all[Math.floor(random() * outOf)];

const goesLater = async (undead: Npc, stays: number): Promise<void> => {
    await activeWorld.ticks(stays);
    if (undead.exists && !isDying(undead)) {
        undead.despawn();
    }
};

const comesAt = async (player: Player, stays: number): Promise<void> => {
    const { instance } = player;
    const at = freeTileAround(player, player.position, 1, COME_WITHIN);
    if (!at) {
        return;
    }
    const undead = await activeWorld.spawnNpc(oneOf(UNDEAD)!, at, 'SOUTH', 0, instance, { respawn: false });
    void goesLater(undead, stays);
    player.playSound(SMOKE_SOUND.comes);
    groundSmoke(instance, at);
    turnOn(undead, player);
    const cry = oneOf(CRIES, CRIES.length + 1);
    if (cry) {
        undead.say(cry);
    }
};

/** All at once, or one a tick for as long as the player is there to be come for. */
export const undeadCome = async (player: Player, stays: number, isOneATick = false): Promise<void> => {
    const count = 1 + Math.floor(random() * MOST_UNDEAD);
    for (let n = 0; n < count && player.inWorld && !isDying(player); n++) {
        await comesAt(player, stays);
        if (isOneATick) {
            await activeWorld.ticks(1);
        }
    }
};
