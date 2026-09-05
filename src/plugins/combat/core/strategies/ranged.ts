import type { Actor } from '@engine/world/actor/actor';
import type { InteractionOutcome } from '@engine/world/actor/interaction';
import { isPlayer } from '@engine/world/actor/util';
import { ammunitionFor, dropSpentAmmunition, projectileOf, spendAmmunition } from '../ammunition';
import { attackAnimationFor, selectedStyle } from '../attack-styles';
import { rangedHitDelay } from '../formulas';
import { queueHit, showBlock } from '../hits';
import { fireProjectile } from '../projectiles';
import { footprintOf, withinReach } from '../reach';
import { playerRangedRoll, resolveSwing } from '../rolls';
import type { AttackStrategy } from '../strategy';
import { attackRangeOf, weaponSpeedOf, wieldedWeapon } from '../weapons';

/**
 * Client cycles between an arrow's arrival and the NPC's block, as for a blade.
 */
const NPC_BLOCK_DELAY = 20;

/**
 * The height the launch graphic plays at over the archer.
 */
const LAUNCH_HEIGHT = 96;

/**
 * How many tiles lie between the attacker and the nearest tile of the target's footprint.
 */
const distanceBetween = (attacker: Actor, target: Actor): number => {
    const size = footprintOf(target);
    const { x, y } = attacker.position;
    const dx = Math.max(target.position.x - x, 0, x - (target.position.x + size - 1));
    const dy = Math.max(target.position.y - y, 0, y - (target.position.y + size - 1));
    return Math.max(dx, dy);
};

/**
 * A player's ranged attack: the bow's range and speed, the arrows' strength and flight. Rapid takes a tick
 * off the speed; longrange adds two tiles. Out of the right arrows the fight ends, with the reason said.
 */
export const ranged: AttackStrategy = {
    reach: (attacker: Actor, target: Actor): boolean => isPlayer(attacker) && withinReach(attacker, target, attackRangeOf(attacker)),

    speed: (attacker: Actor): number => {
        if (!isPlayer(attacker)) {
            return 0;
        }
        const speed = weaponSpeedOf(attacker);
        return selectedStyle(attacker).style.stance === 'rapid' ? speed - 1 : speed;
    },

    perform: async (attacker: Actor, target: Actor): Promise<InteractionOutcome> => {
        if (!isPlayer(attacker)) {
            return false;
        }
        const weapon = wieldedWeapon(attacker);
        const ammunition = weapon ? ammunitionFor(attacker, weapon) : null;
        if (!ammunition) {
            return false;
        }

        const { style } = selectedStyle(attacker);
        const projectile = projectileOf(ammunition);
        const distance = distanceBetween(attacker, target);
        const delay = rangedHitDelay(distance);

        attacker.playAnimation(attackAnimationFor(attacker, style));
        attacker.playGraphics({ id: projectile.launch, delay: 0, height: LAUNCH_HEIGHT });
        fireProjectile(attacker, target, projectile.travel, distance);
        spendAmmunition(attacker, ammunition);

        const struck = target.position.copy();
        const hit = await resolveSwing(attacker, target, playerRangedRoll(attacker), 'ranged', delay);
        hit.landed = () => dropSpentAmmunition(attacker, ammunition, struck);
        queueHit(target, hit);
        showBlock(target, delay * 30 + NPC_BLOCK_DELAY);
    },
};
