import type { Actor } from '@engine/world/actor/actor';
import type { InteractionOutcome } from '@engine/world/actor/interaction';
import { Skill } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { clearAutocast } from '../autocast';
import { applySpellEffects, spellEffectAllowed } from '../effects';
import { magicHitDelay } from '../formulas';
import { queueHit } from '../hits';
import { fireProjectile } from '../projectiles';
import { distanceToFootprint, withinReach } from '../reach';
import { playerMagicRoll, resolveSwing } from '../rolls';
import { npcSoundsOf, playFightSound } from '../sounds';
import { CAST_ANIMATION, type CombatSpell, SPLASH_GRAPHIC, canCast, consumeRunes, spellDamages, spellMaxHit } from '../spells';
import type { AttackStrategy } from '../strategy';

/**
 * How far a spell reaches: the approach range of the game's spell triggers.
 */
const SPELL_RANGE = 10;

/**
 * Ticks before the caster may act again after a cast.
 */
const CAST_SPEED = 5;

/**
 * The heights the cast graphic plays at over the caster and the impact over the target.
 */
const CAST_HEIGHT = 92;
const IMPACT_HEIGHT = 124;

/**
 * One cast of a spell at a target: walk to within ten tiles with a line of sight, take the runes, play the
 * cast, send the projectile, and queue the hit for its flight. A failed roll is a splash: the splash graphic
 * on the target and no splat, but the target is attacked all the same and fights back. A roll that succeeds
 * but does no damage is a zero, shown as one. A curse or a binding has no damage to show: on a successful roll
 * its effect takes at once, as the game applies it, and the target shows only the impact graphic. Without
 * autocast a cast is one cast, so the fight ends with it.
 */
export interface MagicOptions {
    // Keep casting every five ticks, as a staff set to autocast does, rather than ending after one
    autocast?: boolean;
}

export const magic = (spell: CombatSpell, options: MagicOptions = {}): AttackStrategy => ({
    reach: (attacker: Actor, target: Actor): boolean => withinReach(attacker, target, SPELL_RANGE),

    speed: (): number => CAST_SPEED,

    perform: async (attacker: Actor, target: Actor): Promise<InteractionOutcome> => {
        if (!isPlayer(attacker)) {
            return false;
        }
        if (!canCast(attacker, spell)) {
            // A staff that cannot cast its spell forgets it, as the game's does
            if (options.autocast) {
                clearAutocast(attacker);
            }
            return false;
        }
        if (!spellEffectAllowed(attacker, target, spell)) {
            return false;
        }
        consumeRunes(attacker, spell);
        attacker.skills.addExp(Skill.MAGIC, spell.experience);

        const distance = distanceToFootprint(attacker, target);
        const delay = magicHitDelay(distance);
        attacker.playAnimation(spell.animation ?? CAST_ANIMATION);
        if (spell.graphics.cast !== undefined) {
            attacker.playGraphics({ id: spell.graphics.cast, delay: 0, height: CAST_HEIGHT });
        }
        if (spell.graphics.projectile !== undefined) {
            fireProjectile(attacker, target, spell.graphics.projectile, distance);
        }

        const hit = await resolveSwing(attacker, target, playerMagicRoll(attacker, spellMaxHit(attacker, spell)), 'magic', delay);
        const landingCycles = delay * 30;
        playFightSound([attacker, target], spell.sounds?.cast);
        if (!hit.accurate) {
            hit.splat = false;
            target.playGraphics({ id: SPLASH_GRAPHIC, delay: landingCycles, height: CAST_HEIGHT });
            playFightSound([attacker, target], spell.sounds?.fail, landingCycles);
        } else {
            target.playGraphics({ id: spell.graphics.impact, delay: landingCycles, height: IMPACT_HEIGHT });
            playFightSound([attacker, target], spell.sounds?.hit, landingCycles);
            if (isNpc(target)) {
                playFightSound([attacker], npcSoundsOf(target).defend, landingCycles);
            }
            applySpellEffects(target, spell);
            if (!spellDamages(spell)) {
                hit.splat = false;
            }
        }
        queueHit(target, hit);
        return options.autocast ? undefined : false;
    },
});
