import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { InteractionOutcome } from '@engine/world/actor/interaction';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { inMultiwayArea } from '../areas';
import { castAnimationFor } from '../attack-styles';
import { clearAutocast } from '../autocast';
import { bystanders } from '../bystanders';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '../combat-state';
import { applySpellEffects, isImmuneToFreeze, spellEffectAllowed } from '../effects';
import { FROZEN_BY_SPELL } from '../frozen';
import { queueHit, showBlock } from '../hits';
import { fireProjectile, flightCycles, flightTicks, spellProfile } from '../projectiles';
import { strikeFirst } from '../pvp-terms';
import { distanceToFootprint, tilesOffTheTarget, withinReach } from '../reach';
import { playerMagicRoll, resolveSwing } from '../rolls';
import { playFightSound, playSpellLanding } from '../sounds';
import { spellbookOf } from '../spellbook';
import { CAST_ANIMATION, type CombatSpell, SPLASH_GRAPHIC, canCast, consumeRunes, spellCast, spellDamages, spellMaxHit } from '../spells';
import type { AttackStrategy } from '../strategy';
import { teleblock } from '../teleblock';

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

/**
 * The most an Ancient burst or barrage strikes at once, the target included.
 */
const MAX_AREA_TARGETS = 9;

/**
 * A player's spell lands a tick after its flight's whole ticks, as 2004scape queues it after OSRS.
 */
const PLAYER_SPELL_EXTRA_TICKS = 1;

/**
 * What else a burst or barrage strikes: NPCs that can fight, standing within a tile of the target.
 */
const areaTargets = (caster: Player, target: Actor): Actor[] =>
    bystanders(caster, target, target.position, 3, 'magic')
        .filter(({ position }) => Math.max(Math.abs(position.x - target.position.x), Math.abs(position.y - target.position.y)) <= 1)
        .slice(0, MAX_AREA_TARGETS - 1);

/**
 * The spell striking one target: the projectile, the roll, the splash or the impact and the spell's effects, and
 * the hit queued for the flight. An Ice spell's hold, a Smoke spell's poison and a Blood spell's healing come with
 * a successful roll, as the other effects do. Answers whether the roll was one.
 */
const strike = async (caster: Player, target: Actor, spell: CombatSpell): Promise<boolean> => {
    const distance = distanceToFootprint(caster, target);
    // As 2004scape's player_magic: the impact shows as the projectile lands, and a player's spell hits a tick after
    // the flight's whole ticks ("delayed an extra tick in osrs"); a spell with no projectile is timed as one would fly
    const profile = spellProfile(spell.key);
    const landingCycles = flightCycles(profile, distance);
    const delay = flightTicks(landingCycles) + PLAYER_SPELL_EXTRA_TICKS;
    if (spell.graphics.projectile !== undefined) {
        fireProjectile(caster, target, spell.graphics.projectile, distance, profile);
    }
    const hit = await resolveSwing(caster, target, playerMagicRoll(caster, spellMaxHit(caster, spell)), 'magic', delay, {
        spell: spell.key,
    });
    hit.spell = spell.key;
    // An NPC blocks as the spell comes in, whether it lands or splashes (recorded)
    if (isNpc(target)) {
        showBlock(target, landingCycles);
    }
    const impactDelay = spell.graphics.impactDelay ?? landingCycles;
    if (!hit.accurate) {
        hit.splat = false;
        // 3,464 of the 3,468 splashes recorded on NPCs
        target.playGraphics({ id: SPLASH_GRAPHIC, delay: impactDelay, height: IMPACT_HEIGHT });
        playSpellLanding(target, spell.sounds?.fail, impactDelay);
    } else {
        target.playGraphics({ id: spell.graphics.impact, delay: impactDelay, height: spell.graphics.impactHeight ?? IMPACT_HEIGHT });
        playSpellLanding(target, spell.sounds?.hit, spell.sounds?.hitDelay ?? landingCycles);
        applySpellEffects(caster, target, spell);
        if (spell.teleblock && isPlayer(target)) {
            // It takes as it lands, and follows a target who teleports, as a blow does not (the RuneScape wiki)
            target.tickQueue.requestTicks({ ticks: delay, type: QueueType.SOFT }).then(
                () => teleblock(target, caster),
                () => undefined,
            );
        }
        if (spell.freezeOnHit && !target.isFrozen() && !isImmuneToFreeze(target)) {
            target.freeze(isNpc(target) ? spell.freezeOnHit + 1 : spell.freezeOnHit);
            if (isPlayer(target)) {
                hit.landed = () => void target.sendMessage(FROZEN_BY_SPELL);
            }
        }
        hit.poison = spell.poison;
        if (spell.healOfDamage) {
            const share = spell.healOfDamage;
            // "you will heal up to a quarter of the damage inflicted" (Jagex's manual, article 2056, 2 November 2006): not of what was rolled
            hit.landed = inflicted => {
                const healed = Math.min(maxHitpointsOf(caster), hitpointsOf(caster) + Math.floor(inflicted * share));
                setHitpoints(caster, healed);
            };
        }
        if (!spellDamages(spell)) {
            hit.splat = false;
        }
    }
    queueHit(target, hit);
    return !!hit.accurate;
};

/**
 * What a Blood spell tells its caster, with the cast and whatever the blows then come to: of one it struck and of more, on films from 6 December 2006
 * (8vNeG5bHg0Q, 6:04) and 7 August 2006 (1SmEIXMqolY, 2:36). With every one of the 393 casts looked at in OSRS 552, 1702, 101, 1433 and 1779 that
 * struck anybody, in the cast's own tick, and with none that splashed.
 */
const drained = (struck: number): string => `You drain some of your ${struck === 1 ? "opponent's" : "opponents'"} health.`;

export const magic = (spell: CombatSpell, options: MagicOptions = {}): AttackStrategy => ({
    means: 'magic',
    reach: (attacker: Actor, target: Actor): boolean => withinReach(attacker, target, SPELL_RANGE),
    approach: tilesOffTheTarget,

    speed: (): number => CAST_SPEED,

    perform: async (attacker: Actor, target: Actor): Promise<InteractionOutcome> => {
        if (!isPlayer(attacker)) {
            return false;
        }
        // A spell of the other book cannot be cast, as a staff set to an Ancient spell finds after the altar
        if (!canCast(attacker, spell, target) || (spell.book ?? 'standard') !== spellbookOf(attacker)) {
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

        attacker.playAnimation(castAnimationFor(attacker, spell.animation ?? CAST_ANIMATION));
        if (spell.graphics.cast !== undefined) {
            attacker.playGraphics({ id: spell.graphics.cast, delay: 0, height: spell.graphics.castHeight ?? CAST_HEIGHT });
        }
        playFightSound([attacker, target], spell.sounds?.cast);
        spellCast(attacker, spell, target);
        let struck = (await strike(attacker, target, spell)) ? 1 : 0;
        // An Ancient burst or barrage, in a multi-way area, strikes everything within a tile of the target too, each
        // with a roll of its own, for the one set of runes
        if (spell.area && inMultiwayArea(target.position)) {
            for (const other of areaTargets(attacker, target)) {
                if (isPlayer(other)) {
                    strikeFirst(attacker, other, 'magic');
                }
                struck += (await strike(attacker, other, spell)) ? 1 : 0;
            }
        }
        if (spell.healOfDamage && struck > 0) {
            attacker.sendMessage(drained(struck));
        }
        return options.autocast ? undefined : false;
    },
});
