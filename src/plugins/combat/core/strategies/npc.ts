import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Position } from '@engine/world/position';
import { queueHit } from '../hits';
import { npcDetailsOf } from '../npc-details';
import { meleeApproachTiles, withinMeleeReach } from '../reach';
import { npcMeleeRoll, resolveMelee } from '../rolls';
import type { AttackStrategy } from '../strategy';

const DEFAULT_NPC_SPEED = 4;

/**
 * An NPC's attack from its config: its speed and attack animations, its levels plus nine, its offensive stats.
 * Melee only for now; the combat block's type will pick ranged and magic strategies when those exist.
 */
export const npcStrategy = (npc: Npc): AttackStrategy => {
    const details = npcDetailsOf(npc);
    const range = details?.combat?.attackRange ?? 1;
    const speed = details?.offensiveStats?.speed || DEFAULT_NPC_SPEED;
    const attackAnimations = details?.combatAnimations?.attack;
    const animations = Array.isArray(attackAnimations) ? attackAnimations : attackAnimations !== undefined ? [attackAnimations] : [];

    return {
        reach: (attacker: Actor, target: Actor): boolean => withinMeleeReach(attacker, target, range),

        approach: (attacker: Actor, target: Actor): Position[] => (range === 1 ? meleeApproachTiles(attacker, target) : []),

        pursuit: 'direct',

        speed: (): number => speed,

        perform: async (attacker: Actor, target: Actor): Promise<void> => {
            if (animations.length > 0) {
                attacker.playAnimation(animations[randomBetween(0, animations.length - 1)]);
            }
            const hit = await resolveMelee(attacker, target, npcMeleeRoll(npc));
            queueHit(target, hit);
        },

        ended: (): void => {
            // Back to whatever the NPC was doing: wandering, if its spawn lets it
            if (npc.movementRadius > 0) {
                npc.initiateRandomMovement();
            }
        },
    };
};
