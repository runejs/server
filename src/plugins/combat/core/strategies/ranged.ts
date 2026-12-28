import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { InteractionOutcome } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { ammunitionFor, dropSpentAmmunition, projectileOf, spendAmmunition } from '../ammunition';
import { attackAnimationFor, selectedStyle } from '../attack-styles';
import { queueHit, showBlock } from '../hits';
import { RANGED_POISON_CHANCE, RANGED_POISON_PENALTY, venomOf } from '../poison';
import { ARROW, BOLT, type ProjectileProfile, THROWN, fireProjectile, flightCycles, playerShotTicks } from '../projectiles';
import { distanceToFootprint, tilesOffTheTarget, withinReach } from '../reach';
import { type MeleeRoll, playerRangedRoll, resolveSwing } from '../rolls';
import { shotEffectOf } from '../shot-effects';
import { playFightSound, swingSoundOf } from '../sounds';
import { takeSpecial } from '../specials';
import type { AttackStrategy } from '../strategy';
import { attackRangeOf, isThrownWeapon, weaponSpeedOf, wieldedWeapon } from '../weapons';

/**
 * The height the launch graphic plays at over the archer.
 */
const LAUNCH_HEIGHT = 96;
/**
 * The ogre bow's arrows play theirs lower.
 *
 * UNVERIFIED (CB-134): Lost City 377 alone (player_ranged.rs2); a film or a recording of 2006's ogre bow shot by a player would settle it.
 */
const LAUNCH_HEIGHTS: Record<number, number> = { 243: 50 };

export interface ShotOptions {
    // The animation and launch graphic of a special, in place of the style's and the ammunition's
    animation?: number;
    launchGraphic?: number;
    // How high the launch graphic plays, and how many client cycles on
    launchHeight?: number;
    launchDelay?: number;
    // The sound of a special, in place of the bow's or the throw's; null for none
    sound?: number | null;
    // The graphic that flies, in place of the ammunition's
    travelGraphic?: number;
    // How it flies, when not as the weapon's shots do
    profile?: ProjectileProfile;
    // The roll to shoot with, in place of the player's plain ranged roll
    roll?: (plain: MeleeRoll) => MeleeRoll;
    // The shot cannot miss
    guaranteed?: boolean;
    // Runs as the hit lands, with the damage it dealt (Soulshot's drain)
    onLanded?: (damage: number) => void;
}

/**
 * One shot: the animation, the launch graphic and the projectile, the roll, the arrow spent and dropped where
 * it struck, the block. Returns how much ammunition is left, or null when there was none to shoot.
 */
export const shoot = async (attacker: Player, target: Actor, options: ShotOptions = {}): Promise<number | null> => {
    const weapon = wieldedWeapon(attacker);
    const ammunition = weapon ? ammunitionFor(attacker, weapon) : null;
    if (!ammunition) {
        return null;
    }

    const { style } = selectedStyle(attacker);
    const projectile = projectileOf(ammunition);
    const distance = distanceToFootprint(attacker, target);
    const crossbow = weapon?.equipmentData?.weaponInfo?.style === 'crossbow';
    const profile = options.profile ?? (crossbow ? BOLT : isThrownWeapon(weapon) ? THROWN : ARROW);
    const landing = flightCycles(profile, distance);
    const delay = playerShotTicks(profile, distance);

    attacker.playAnimation(options.animation ?? attackAnimationFor(attacker, style));
    playFightSound([attacker, target], options.sound === undefined ? swingSoundOf(attacker, style) : (options.sound ?? undefined));
    // A crossbow shows none: its animation has the bolt in it. Recorded so with every crossbow of 31 July 2006 on; graphic 28, the
    // launch of the crossbows before them (Lost City 377, May 2006), is a dragon knife in OSRS
    const launch = options.launchGraphic ?? (crossbow ? undefined : projectile.launch);
    if (launch !== undefined) {
        attacker.playGraphics({
            id: launch,
            delay: options.launchDelay ?? 0,
            height: options.launchHeight ?? LAUNCH_HEIGHTS[launch] ?? LAUNCH_HEIGHT,
        });
    }
    fireProjectile(attacker, target, options.travelGraphic ?? projectile.travel, distance, profile);
    // The roll reads the worn bonuses, so it comes before the last dart leaves the hand
    const struck = target.position.copy();
    const plain = playerRangedRoll(attacker);
    const effect = shotEffectOf(ammunition, attacker, target);
    const roll = options.roll ?? effect?.roll;
    const hit = await resolveSwing(attacker, target, roll ? roll(plain) : plain, 'ranged', delay, {
        guaranteed: options.guaranteed || effect?.strikesHome,
    });
    hit.poison = venomOf(ammunition, RANGED_POISON_CHANCE, RANGED_POISON_PENALTY);
    const works = effect && hit.accurate ? effect : undefined;
    if (works) {
        // With the shot, not as it lands, and after as many client CYCLES as the shot takes ticks: 1 or 2. So recorded in OSRS of the ruby, the onyx,
        // the diamond and the pearl; the rest of those recordings, with 60, are of a bow only the Leagues have
        target.playGraphics({ id: works.graphic, delay, height: 0 });
        if (works.heardAround === undefined) {
            attacker.playSound(works.sound, 1, delay);
        } else {
            const { position, instance } = target;
            activeWorld.playLocationSound(position, instance.instanceId, works.sound, 1, works.heardAround, works.heardAround, delay);
        }
        hit.poison = works.poison ?? hit.poison;
    }
    const left = spendAmmunition(attacker, ammunition);

    hit.landed = inflicted => {
        dropSpentAmmunition(attacker, ammunition, struck);
        options.onLanded?.(inflicted);
        works?.landed?.(inflicted);
    };
    queueHit(target, hit);
    showBlock(target, landing);

    if (left === 0 && isThrownWeapon(ammunition)) {
        attacker.sendMessage('That was your last one!');
    }
    return left;
};

/**
 * A player's ranged attack: the bow's range and speed, the arrows' strength and flight, or a thrown weapon's
 * own. Rapid takes a tick off the speed; longrange adds two tiles. Out of the right arrows the fight ends,
 * with the reason said; the last dart is thrown, and then it ends. An armed special is the shot instead.
 */
export const ranged: AttackStrategy = {
    means: 'ranged',
    reach: (attacker: Actor, target: Actor): boolean => isPlayer(attacker) && withinReach(attacker, target, attackRangeOf(attacker)),
    approach: tilesOffTheTarget,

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
        const special = takeSpecial(attacker);
        if (special) {
            await special(attacker, target);
            return;
        }
        const left = await shoot(attacker, target);
        if (left === null) {
            return false;
        }
        // A thrown weapon is its own ammunition: the last one thrown ends the fight
        if (left === 0 && isThrownWeapon(wieldedWeapon(attacker))) {
            return false;
        }
    },
};
