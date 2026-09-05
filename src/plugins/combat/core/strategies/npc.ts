import { findItem } from '@engine/config/config-handler';
import { random, randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Position } from '@engine/world/position';
import { IN_COMBAT_TICKS, combatStateOf, underAttackBy } from '../combat-state';
import { rangedHitDelay } from '../formulas';
import { queueHit, showBlock } from '../hits';
import { npcDetailsOf } from '../npc-details';
import { fireProjectile } from '../projectiles';
import { distanceToFootprint, meleeApproachTiles, withinMeleeReach } from '../reach';
import { npcMeleeRoll, npcRangedRoll, resolveMelee, resolveSwing } from '../rolls';
import type { AttackStrategy } from '../strategy';

const DEFAULT_NPC_SPEED = 4;
const MAX_RANGE_BEYOND_WANDER = 2;

/**
 * Client cycles between an NPC's arrow arriving and the player's block.
 */
const BLOCK_DELAY = 20;

/**
 * The height the launch graphic plays at over a shooting NPC.
 */
const LAUNCH_HEIGHT = 96;

/**
 * How often what an NPC shoots falls at its target's feet: about one in seven, as the game has it.
 */
const AMMUNITION_DROP_CHANCE = 0.14;
const SPENT_AMMUNITION_TICKS = 200;

/**
 * The retaliation flinch: an NPC that is hit while idle swings back after half its attack rate.
 */
export const retaliationDelay = (npc: Npc): number => Math.floor((npcDetailsOf(npc)?.offensiveStats?.speed || DEFAULT_NPC_SPEED) / 2);

/**
 * An NPC's shot: the launch graphic over it, the projectile to every player in view, the hit queued for the
 * flight with the block timed to its arrival, and now and then what it shot falling at the target's feet.
 */
const shoot = async (npc: Npc, target: Actor): Promise<void> => {
    const combat = npcDetailsOf(npc)?.combat;
    const distance = distanceToFootprint(npc, target);
    const delay = rangedHitDelay(distance);
    if (combat?.projectile?.launch !== undefined) {
        npc.playGraphics({ id: combat.projectile.launch, delay: 0, height: LAUNCH_HEIGHT });
    }
    if (combat?.projectile) {
        fireProjectile(npc, target, combat.projectile.travel, distance);
    }
    const struck = target.position.copy();
    const hit = await resolveSwing(npc, target, npcRangedRoll(npc), 'ranged', delay);
    const ammunition = combat?.ammunition ? findItem(combat.ammunition) : null;
    if (ammunition) {
        hit.landed = () => {
            if (random() < AMMUNITION_DROP_CHANCE) {
                npc.instance.spawnWorldItem({ itemId: ammunition.gameId, amount: 1 }, struck, { expires: SPENT_AMMUNITION_TICKS });
            }
        };
    }
    queueHit(target, hit);
    showBlock(target, delay * 30 + BLOCK_DELAY);
};

/**
 * An NPC's attack from its config: its speed and attack animations, its levels plus nine, its offensive stats.
 * A ranged NPC shoots from its attack range with a line of sight, and closes in directly otherwise.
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
            // The target has led the NPC too far from home: it lets go and goes back to what it was doing. One
            // that shoots keeps a target as far as its max range and its attack range together, as the game does
            const dx = Math.abs(target.position.x - npc.initialPosition.x);
            const dy = Math.abs(target.position.y - npc.initialPosition.y);
            if (range > 1) {
                if (Math.max(dx, dy) > maxRange + range) {
                    return 'end';
                }
            } else if (Math.max(dx, dy) > maxRange + 1 || (dx === maxRange + 1 && dy === maxRange + 1)) {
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
            if (details?.combat?.type === 'ranged') {
                await shoot(npc, target);
                return;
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
