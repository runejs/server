import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, forgetAttackers, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { loseBlowsOnTheWay } from '@plugins/combat/core/departure';

/**
 * The rock crabs of Rellekka and Waterbirth, and the giant ones and the rock lobsters under the island: "as you walk past, you may
 * find that a rock suddenly wakes up and is in fact a rock crab" (Jagex's manual, articles 2593, 2595 and 2601, 2 November 2006).
 *
 * How it goes is recorded in OSRS, 373 of them waking:
 * - A rock never strolls: 543 of 543 came into view on the same tile. It notices a player of any level a tile away, a giant or a
 *   lobster two from its south-west tile (their configs), steps up if it must, and wakes as it reaches them.
 * - It strikes the tick after. Only the lobster shows its waking (2861).
 * - Left alone it stays a crab and wanders, and is a rock again on its own tile, whole, a set time after it woke, in the middle of a
 *   fight too; it may wake again in the next tick. Lost City 377's engine has it so: a shape taken for a while (Npc.changeType).
 *
 * UNVERIFIED (CB-45): that set time. It is 1,000 ticks for OSRS's ammonite crabs, 320 for its sand crabs; the rock crabs were not seen
 * to lie down, but one was awake 918 ticks after it woke, and giants up to 997, and rocks from 1,017. The lobsters' is taken to be the
 * same. A recording, or a film before 2007, of one left alone for ten minutes would settle it.
 */
const AWAKE = new Map([
    ['rs:rocks', 'rs:rock_crab'],
    ['rs:rocks:1268', 'rs:rock_crab:1267'],
    ['rs:boulder:2453', 'rs:giant_rock_crab'],
    ['rs:boulder:2886', 'rs:giant_rock_crab:2885'],
    ['rs:rock:2890', 'rs:rock_lobster'],
]);
const ROCKS = [...AWAKE.keys()];
export const AWAKE_TICKS = 1000;
const STRIKES_AFTER = 1;
const LOBSTER_SPRINGS_UP = 2861;
/** How far a crab wanders from where it lay: Lost City 377's for any NPC that says nothing else. */
const WANDERS = 5;

const lieDown = (npc: Npc, rock: string): void => {
    const state = combatStateOf(npc);
    for (const actor of [...state.attackers.keys(), ...state.damageLog.keys()]) {
        const theirs = combatStateOf(actor);
        if (theirs.target === npc) {
            theirs.target = null;
        }
    }
    state.target = null;
    npc.interaction.cancel();
    npc.haltRandomMovement();
    npc.walkingQueue.clear();
    npc.movementRadius = 0;
    setPhase(npc, rock);
    forgetAttackers(npc);
    loseBlowsOnTheWay(npc);
    setHitpoints(npc, maxHitpointsOf(npc));
    npc.stopAnimation();
    npc.teleport(npc.initialPosition.copy());
};

const wake = (npc: Npc): void => {
    const rock = npc.key;
    const crab = AWAKE.get(rock);
    if (!crab || !npc.exists || isDying(npc)) {
        return;
    }
    npc.movementRadius = WANDERS;
    setPhase(npc, crab);
    if (crab === 'rs:rock_lobster') {
        npc.playAnimation(LOBSTER_SPRINGS_UP);
    }
    // On its own clock, so that it lies down in its turn; one that dies first is a rock when it comes back
    npc.tickQueue.requestTicks({ ticks: AWAKE_TICKS, type: QueueType.SOFT }).then(
        () => !isDying(npc) && lieDown(npc, rock),
        () => undefined,
    );
};

const reaches: npcAttackActionHandler = ({ npc, replace }) => {
    replace(() => wake(npc), { speed: STRIKES_AFTER });
};

/** Nobody fights a rock: the client offers no Attack on one, but a spell can be pointed at it. */
setAttackRule('rock-crabs', (_player, target) => (isNpc(target) && AWAKE.has(target.key) ? "You can't attack this npc." : undefined));

export default {
    pluginId: 'rs:rock_crabs',
    hooks: [{ type: 'npc_attack', npcs: ROCKS, handler: reaches }],
} satisfies ContentPlugin;
