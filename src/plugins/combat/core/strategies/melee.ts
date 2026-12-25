import type { Actor } from '@engine/world/actor/actor';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import type { Position } from '@engine/world/position';
import { attackAnimationFor, selectedStyle } from '../attack-styles';
import { queueHit, showBlock } from '../hits';
import { MELEE_POISON_CHANCE, venomOf } from '../poison';
import { meleeApproachTiles, withinMeleeReach } from '../reach';
import { playerMeleeRoll, resolveMelee } from '../rolls';
import { npcSoundsOf, playFightSound, swingSoundOf } from '../sounds';
import { strikesBetweenSwings, takeSpecial } from '../specials';
import type { AttackStrategy } from '../strategy';
import { DEFAULT_ATTACK_RANGE, DEFAULT_WEAPON_SPEED, attackRangeOf, weaponSpeedOf, wieldedWeapon } from '../weapons';

/**
 * A player's melee: the wielded weapon's style, speed, range, bonuses and animations, or fists. A halberd's
 * range of two reaches over a fence, as the game's does.
 */
export const melee: AttackStrategy = {
    means: 'melee',
    reach: (attacker: Actor, target: Actor): boolean =>
        withinMeleeReach(attacker, target, isPlayer(attacker) ? attackRangeOf(attacker) : DEFAULT_ATTACK_RANGE),

    approach: (attacker: Actor, target: Actor): Position[] => meleeApproachTiles(attacker, target),

    speed: (attacker: Actor): number => (isPlayer(attacker) ? weaponSpeedOf(attacker) : DEFAULT_WEAPON_SPEED),

    hastens: (attacker: Actor): boolean => isPlayer(attacker) && strikesBetweenSwings(attacker),

    perform: async (attacker: Actor, target: Actor): Promise<void> => {
        if (!isPlayer(attacker)) {
            return;
        }
        // An armed special, with the energy for it, is this swing
        const special = takeSpecial(attacker);
        if (special) {
            await special(attacker, target);
            return;
        }
        const { style } = selectedStyle(attacker);
        attacker.playAnimation(attackAnimationFor(attacker, style));
        playFightSound([attacker, target], swingSoundOf(attacker, style));
        const hit = await resolveMelee(attacker, target, playerMeleeRoll(attacker));
        hit.poison = venomOf(wieldedWeapon(attacker), MELEE_POISON_CHANCE);
        queueHit(target, hit);
        showBlock(target);
        if (isNpc(target)) {
            playFightSound([attacker], npcSoundsOf(target).defend);
        }
    },
};
