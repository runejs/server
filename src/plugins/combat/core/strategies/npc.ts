import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Position } from '@engine/world/position';
import { queueHit, showBlock } from '../hits';
import { IN_COMBAT_TICKS, combatStateOf, underAttackBy } from '../combat-state';
import { npcDetailsOf } from '../npc-details';
import { meleeApproachTiles, withinMeleeReach } from '../reach';
import { npcMeleeRoll, resolveMelee } from '../rolls';
import type { AttackStrategy } from '../strategy';

const DEFAULT_NPC_SPEED = 4;
const MAX_RANGE_BEYOND_WANDER = 2;

/**
 * The retaliation flinch: an NPC that is hit while idle swings back after half its attack rate.
 */
export const retaliationDelay = (npc: Npc): number => Math.floor((npcDetailsOf(npc)?.offensiveStats?.speed || DEFAULT_NPC_SPEED) / 2);

/**
 * An NPC's attack from its config: its speed and attack animations, its levels plus nine, its offensive stats.
 * Melee only for now; the combat block's type will pick ranged and magic strategies when those exist.
 */
export const npcStrategy = (npc: Npc): AttackStrategy => {
    const details = npcDetailsOf(npc);
    const range = details?.combat?.attackRange ?? 1;
    // How far from its spawn an NPC will pursue: its wander radius and a little, as the game defaults it
    const maxRange = details?.combat?.maxRange ?? npc.movementRadius + MAX_RANGE_BEYOND_WANDER;
    const speed = details?.offensiveStats?.speed || DEFAULT_NPC_SPEED;
    const attackAnimations = details?.combatAnimations?.attack;
    const animations = Array.isArray(attackAnimations) ? attackAnimations : attackAnimations !== undefined ? [attackAnimations] : [];

    return {
        reach: (attacker: Actor, target: Actor): boolean => withinMeleeReach(attacker, target, range),

        approach: (attacker: Actor, target: Actor): Position[] => (range === 1 ? meleeApproachTiles(attacker, target) : []),

        pursuit: 'direct',

        check: (attacker: Actor, target: Actor): 'attack' | 'wait' | 'end' => {
            // The target has led the NPC too far from home: it lets go and goes back to what it was doing
            const dx = Math.abs(target.position.x - npc.initialPosition.x);
            const dy = Math.abs(target.position.y - npc.initialPosition.y);
            if (Math.max(dx, dy) > maxRange + 1 || (dx === maxRange + 1 && dy === maxRange + 1)) {
                return 'end';
            }
            // Single-way combat: a target another NPC is fighting is left alone
            if (underAttackBy(target).some(other => other !== attacker && other.type === 'npc')) {
                return 'end';
            }
            // And an NPC another player has just hit holds its target without swinging
            if (underAttackBy(attacker).some(other => other !== target && other.type === 'player')) {
                return 'wait';
            }
            return 'attack';
        },

        speed: (): number => speed,

        perform: async (attacker: Actor, target: Actor): Promise<void> => {
            if (animations.length > 0) {
                attacker.playAnimation(animations[randomBetween(0, animations.length - 1)]);
            }
            const hit = await resolveMelee(attacker, target, npcMeleeRoll(npc));
            queueHit(target, hit);
            showBlock(target);
        },

        ended: (): void => {
            // Back to whatever the NPC was doing: wandering, if its spawn lets it
            if (npc.movementRadius > 0) {
                npc.initiateRandomMovement();
            }
        },
    };
};
