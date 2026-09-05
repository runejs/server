import type { Actor } from '@engine/world/actor/actor';
import type { InteractionOutcome } from '@engine/world/actor/interaction';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { ammunitionFor, dropSpentAmmunition, projectileOf, spendAmmunition } from '../ammunition';
import { attackAnimationFor, selectedStyle } from '../attack-styles';
import { rangedHitDelay } from '../formulas';
import { queueHit, showBlock } from '../hits';
import { RANGED_POISON_CHANCE, RANGED_POISON_PENALTY, venomOf } from '../poison';
import { fireProjectile } from '../projectiles';
import { distanceToFootprint, withinReach } from '../reach';
import { playerRangedRoll, resolveSwing } from '../rolls';
import { npcSoundsOf, playFightSound, swingSoundOf } from '../sounds';
import type { AttackStrategy } from '../strategy';
import { attackRangeOf, isThrownWeapon, weaponSpeedOf, wieldedWeapon } from '../weapons';

/**
 * Client cycles between an arrow's arrival and the NPC's block, as for a blade.
 */
const NPC_BLOCK_DELAY = 20;

/**
 * The height the launch graphic plays at over the archer.
 */
const LAUNCH_HEIGHT = 96;

/**
 * A player's ranged attack: the bow's range and speed, the arrows' strength and flight, or a thrown weapon's
 * own. Rapid takes a tick off the speed; longrange adds two tiles. Out of the right arrows the fight ends,
 * with the reason said; the last dart is thrown, and then it ends.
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
        const distance = distanceToFootprint(attacker, target);
        const delay = rangedHitDelay(distance);

        attacker.playAnimation(attackAnimationFor(attacker, style));
        playFightSound([attacker, target], swingSoundOf(attacker, style));
        attacker.playGraphics({ id: projectile.launch, delay: 0, height: LAUNCH_HEIGHT });
        fireProjectile(attacker, target, projectile.travel, distance);
        // The roll reads the worn bonuses, so it comes before the last dart leaves the hand
        const struck = target.position.copy();
        const hit = await resolveSwing(attacker, target, playerRangedRoll(attacker), 'ranged', delay);
        hit.poison = venomOf(ammunition, RANGED_POISON_CHANCE, RANGED_POISON_PENALTY);
        const left = spendAmmunition(attacker, ammunition);

        hit.landed = () => dropSpentAmmunition(attacker, ammunition, struck);
        queueHit(target, hit);
        showBlock(target, delay * 30 + NPC_BLOCK_DELAY);
        if (isNpc(target)) {
            playFightSound([attacker], npcSoundsOf(target).defend, delay * 30 + NPC_BLOCK_DELAY);
        }

        if (left === 0 && isThrownWeapon(ammunition)) {
            attacker.sendMessage('That was your last one!');
            return false;
        }
    },
};
