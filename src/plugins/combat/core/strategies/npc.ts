import type { NpcAttackAction, NpcAttackReplacement } from '@engine/action/pipe/npc-attack.action';
import { findItem } from '@engine/config/config-handler';
import type { NpcAttackConfig } from '@engine/config/npc-config';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '../areas';
import { IN_COMBAT_TICKS, combatStateOf, flinchTicks, isDying, underAttackBy } from '../combat-state';
import {
    BREATH_BACKS_OFF,
    BREATH_CLOSES_IN,
    breathe,
    breatheFromAfar,
    breathesByPlace,
    breathesFrom,
    breathesThisTurn,
    mustBreatheFromAfar,
} from '../dragonfire';
import { applySpellEffects, drainStat } from '../effects';
import { type PendingHit, queueHit, showBlock } from '../hits';
import { chooseAttack, drainsAllowed, farthestReach, findsLowered, keepsTruce, npcAttacksOf, usableAttacks } from '../npc-attacks';
import { npcDetailsOf } from '../npc-details';
import {
    type ProjectileProfile,
    SPELL,
    THROWN,
    fireProjectile,
    flightCycles,
    flightDistance,
    flightTicks,
    spellProfile,
} from '../projectiles';
import { distanceToFootprint, footprintOf, meleeApproachTiles, withinMeleeReach } from '../reach';
import { isRetreating, retreat, shouldRetreat } from '../retreat';
import { type MeleeRoll, npcMagicRoll, npcMeleeRoll, npcRangedRoll, resolveMelee, resolveSwing } from '../rolls';
import { npcSoundsOf, playFightSound } from '../sounds';
import { CAST_ANIMATION, SPLASH_GRAPHIC, spellByKey } from '../spells';
import type { AttackStrategy } from '../strategy';

const DEFAULT_NPC_SPEED = 4;
const MAX_RANGE_BEYOND_WANDER = 2;

/**
 * The height the launch graphic plays at over a shooting NPC.
 */
const LAUNCH_HEIGHT = 96;

/**
 * How often what an NPC shoots falls at its target's feet: about one in seven, and less often the better the arrow (Mod Ash's figures, in
 * Lost City 377's npc_drop_ammo).
 */
const AMMUNITION_DROP_CHANCE = 0.14;
const BETTER_AMMUNITION: Record<string, number> = { 'rs:steel_arrow': 0.12, 'rs:mithril_arrow': 0.1, 'rs:adamant_arrow': 0.08 };
const SPENT_AMMUNITION_TICKS = 200;

/**
 * The retaliation flinch: an NPC that is hit while idle swings back after half its attack rate.
 */
export const retaliationDelay = (npc: Npc): number => flinchTicks(npcDetailsOf(npc)?.offensiveStats?.speed || DEFAULT_NPC_SPEED);

/**
 * The graphic over the NPC as it attacks, at its profile's height and delay: once a turn, however many its attack
 * lands on.
 */
const playLaunch = (npc: Npc, attack: NpcAttackConfig, profile: ProjectileProfile, height: number): void => {
    if (attack.projectile?.launch !== undefined) {
        npc.playGraphics({ id: attack.projectile.launch, delay: profile.launchDelay ?? 0, height: profile.launchHeight ?? height });
    }
};

/**
 * A sound of an attack, for the player at one end of it or, given a radius, for everyone that near the tile it is made on.
 */
const playAttackSound = (at: Actor, hearer: Actor, sound: number | undefined, radius: number | undefined, clientDelay = 0): void => {
    if (sound !== undefined && radius !== undefined) {
        activeWorld.playLocationSound(at.position, at.instance.instanceId, sound, 1, radius, radius, clientDelay);
    } else {
        playFightSound([hearer], sound, clientDelay);
    }
};

/**
 * The graphic and sound on the target as the attack lands, at the flight's end cycle: its impact on a hit, its miss
 * graphic and miss sound on a miss, when it has them. A hit's sound waits for the landing as a spell's does (recorded for
 * Steelwill; Lost City 377's npc_spell_success, where 2004's had it at the cast).
 */
const playLanding = (target: Actor, attack: NpcAttackConfig, accurate: boolean, landing: number, fallback?: number): void => {
    playAttackSound(target, target, accurate ? attack.impactSound : attack.missSound, attack.impactSoundRadius, landing);
    const graphic = accurate ? attack.impact : (attack.missImpact ?? fallback);
    if (graphic !== undefined) {
        target.playGraphics({
            id: graphic,
            delay: landing,
            height: accurate ? (attack.impactHeight ?? IMPACT_HEIGHT) : graphic === SPLASH_GRAPHIC ? IMPACT_HEIGHT : CAST_HEIGHT,
        });
    }
};

/** Sends the blow off. What content has it show comes last, over the impact: an actor shows one graphic at a time. */
const sendHit = (target: Actor, hit: PendingHit): void => {
    if (hit.shows) {
        target.playGraphics(hit.shows);
    }
    queueHit(target, hit);
};

/** How a ranged attack's shot flies: its profile, or a thrown weapon's. */
const rangedProfileOf = (attack: NpcAttackConfig): ProjectileProfile => attack.projectile?.profile ?? THROWN;

/** An attack's own max and min hit over the roll its levels make (Graardor's smash, 15 to 35). */
const withOwnHits = (roll: MeleeRoll, attack: NpcAttackConfig): MeleeRoll => ({
    ...roll,
    maxHit: attack.maxHit ?? roll.maxHit,
    minHit: attack.minHit,
});

/**
 * An NPC's shot: the projectile to every player in view, the hit queued for the flight's whole ticks with the
 * impact and the block timed to its arrival, and now and then what it shot falling at the target's feet.
 */
const shoot = async (npc: Npc, target: Actor, attack: NpcAttackConfig): Promise<void> => {
    const combat = npcDetailsOf(npc)?.combat;
    const distance = flightDistance(npc, target);
    // A shot flies as its attack's profile says, or as a thrown weapon does, as 2004scape's npc_combat_ranged sends
    // every NPC's
    const profile = rangedProfileOf(attack);
    const landing = flightCycles(profile, distance);
    const delay = flightTicks(landing);
    if (attack.projectile?.travel !== undefined) {
        fireProjectile(npc, target, attack.projectile.travel, distance, profile);
    }
    const struck = target.position.copy();
    const hit = await resolveSwing(npc, target, withOwnHits(npcRangedRoll(npc), attack), 'ranged', delay);
    hit.poison = combat?.poisonSeverity;
    const ammunition = attack.ammunition ? findItem(attack.ammunition) : null;
    if (ammunition) {
        hit.landed = () => {
            if (random() < (BETTER_AMMUNITION[ammunition.key] ?? AMMUNITION_DROP_CHANCE)) {
                npc.instance.spawnWorldItem({ itemId: ammunition.gameId, amount: 1 }, struck, { expires: SPENT_AMMUNITION_TICKS });
            }
        };
    }
    playLanding(target, attack, hit.accurate === true, landing);
    sendHit(target, hit);
    showBlock(target, landing);
};

/**
 * The heights a spell's graphics play at over the caster and the target.
 */
const CAST_HEIGHT = 92;
const IMPACT_HEIGHT = 124;

/**
 * An NPC's spell, the one its config names: the cast graphic over it, the projectile, and the hit queued
 * for the flight with the impact on the target, or the splash and no splat when the roll fails. A curse or a
 * binding takes at once on a successful roll. One whose stat is lowered already is cursed again or not by the NPC's habit.
 * Whether it lands or not, the target blocks as it comes in (recorded of Ahrim, his curses too).
 */
const castSpell = async (npc: Npc, target: Actor, attack: NpcAttackConfig): Promise<void> => {
    const spell = attack.spell ? spellByKey(attack.spell) : undefined;
    if (!spell) {
        // A caster of its own, no spell of the player's book (Steelwill's sonic blast, the skeleton mage's rot): its
        // own graphics, if it has them, and a magic hit of up to its max hit, splashing when it misses; one that lowers
        // stats lowers them as it lands, and without a max hit does no damage and shows no splat
        if (attack.maxHit !== undefined || attack.drains) {
            if (!drainsAllowed(attack, target)) {
                return;
            }
            if (attack.atOnce) {
                const hit = await resolveSwing(npc, target, withOwnHits(npcMagicRoll(npc, attack.maxHit ?? 0), attack), 'magic', 0);
                hit.splat = hit.damage > 0;
                sendHit(target, hit);
                return;
            }
            if (attack.asABlow) {
                sendHit(target, await resolveSwing(npc, target, withOwnHits(npcMagicRoll(npc, attack.maxHit ?? 0), attack), 'magic', 0));
                showBlock(target, 0);
                return;
            }
            const distance = flightDistance(npc, target);
            const profile = attack.projectile?.profile ?? SPELL;
            const landing = flightCycles(profile, distance);
            const delay = flightTicks(landing);
            if (attack.projectile?.travel !== undefined) {
                fireProjectile(npc, target, attack.projectile.travel, distance, profile);
            }
            const hit = await resolveSwing(npc, target, withOwnHits(npcMagicRoll(npc, attack.maxHit ?? 0), attack), 'magic', delay);
            playLanding(target, attack, hit.accurate === true, landing, SPLASH_GRAPHIC);
            if (hit.accurate && attack.freeze) {
                target.freeze(attack.freeze);
            }
            if (hit.accurate && attack.drains && (attack.whenLowered === 'stacks' || !findsLowered(attack, target))) {
                // npc_stat_change_effect: one message however many stats it lowers
                for (const drain of attack.drains) {
                    drainStat(target, drain.skill, drain.constant, drain.percent);
                }
                if (isPlayer(target)) {
                    target.sendMessage(attack.drains.find(({ line }) => line)?.line ?? 'You feel weakened.');
                }
            }
            if (!hit.accurate || attack.maxHit === undefined) {
                hit.splat = false;
            }
            sendHit(target, hit);
            showBlock(target, landing);
        }
        return;
    }
    if ((spell.freeze && target.isFrozen()) || !drainsAllowed(attack, target)) {
        return;
    }
    const wasted = attack.whenLowered === 'splashes' && findsLowered(attack, target);
    const distance = flightDistance(npc, target);
    // The impact shows as the projectile lands; an NPC's spell hits in the flight's whole ticks (npc_spell_success)
    const profile = attack.projectile?.profile ?? spellProfile(spell.key);
    const landingCycles = flightCycles(profile, distance);
    const delay = flightTicks(landingCycles);
    if (spell.graphics.cast !== undefined) {
        npc.playGraphics({ id: spell.graphics.cast, delay: profile.launchDelay ?? 0, height: profile.launchHeight ?? CAST_HEIGHT });
    }
    // The attack's own graphic to fly, if it names one, or the spell's
    const travel = attack.projectile?.travel ?? spell.graphics.projectile;
    if (travel !== undefined) {
        fireProjectile(npc, target, travel, distance, profile);
    }
    // The spell's sounds, as a player's cast plays them: the cast now, the hit or the fail as it lands, but for the gods' below
    playAttackSound(npc, target, spell.sounds?.cast, attack.soundRadius);

    // An attack's own max hit over its spell's (the Bandos spiritual mage's Earth Wave hits up to 17, not 15)
    const hit = await resolveSwing(npc, target, withOwnHits(npcMagicRoll(npc, spell.maxHit ?? 0), attack), 'magic', delay, {
        spell: spell.key,
    });
    if (wasted) {
        hit.accurate = false;
    }
    // The gods' spells fly nowhere: seen after their own 64 cycles from any distance, and heard at once, a miss with the god's own sound. OSRS
    // of the Mage Arena's mages (3344, 4155) and Zamorak's (1463): 207 misses and 23 hits, every one
    const heardAtOnce = spell.sounds?.monsterFail !== undefined;
    const impactDelay = spell.graphics.impactDelay ?? landingCycles;
    playAttackSound(
        target,
        target,
        hit.accurate ? spell.sounds?.hit : (spell.sounds?.monsterFail ?? spell.sounds?.fail),
        attack.impactSoundRadius,
        heardAtOnce ? 0 : landingCycles,
    );
    if (!hit.accurate) {
        hit.splat = false;
        // As high as a hit's impact: 5,372 recorded on a player, of every caster but two dragons of 2017
        target.playGraphics({ id: SPLASH_GRAPHIC, delay: impactDelay, height: IMPACT_HEIGHT });
    } else {
        target.playGraphics({ id: spell.graphics.impact, delay: impactDelay, height: spell.graphics.impactHeight ?? IMPACT_HEIGHT });
        applySpellEffects(npc, target, spell, attack.whenLowered === 'stacks');
        if (spell.maxHit === undefined) {
            hit.splat = false;
        }
    }
    sendHit(target, hit);
    showBlock(target, landingCycles);
};

/**
 * An NPC's attack from its config: its speed and attack animations, its levels plus nine, its offensive stats.
 * A ranged or magic NPC attacks from its attack range with a line of sight, and closes in directly otherwise.
 */
/**
 * Who an attack lands on: its target, or for an area attack every player within its radius of the NPC, on its level
 * and in its instance, not dying (Graardor's smash on everyone in his room), its target among them.
 */
export const areaTargets = (npc: Npc, target: Actor, attack: NpcAttackConfig): Actor[] => {
    if (!attack.area) {
        return [target];
    }
    if (typeof attack.area === 'object') {
        const room = attack.area;
        const inRoom = (at: Position) =>
            at.level === npc.position.level &&
            at.x >= room.x &&
            at.x < room.x + room.width &&
            at.y >= room.y &&
            at.y < room.y + room.height;
        const centre = { x: room.x + Math.floor(room.width / 2), y: room.y + Math.floor(room.height / 2) };
        const side = Math.max(room.width, room.height) + 1;
        const others = activeWorld
            .findNearbyPlayers(new Position(centre.x, centre.y, npc.position.level), side, npc.instance.instanceId)
            .filter(player => player !== target && inRoom(player.position) && !isDying(player));
        return [target, ...others];
    }
    const radius = attack.area;
    const around = activeWorld
        .findNearbyPlayers(npc.position, (radius + footprintOf(npc)) * 2 + 1, npc.instance.instanceId)
        .filter(player => player !== target && !isDying(player) && distanceToFootprint(player, npc) <= radius);
    return [target, ...around];
};

export const npcStrategy = (npc: Npc): AttackStrategy => {
    const details = npcDetailsOf(npc);
    const attacks = npcAttacksOf(npc);
    // One that casts from afar and then comes up to its target: until it does, it only casts
    const closesIn = details?.combat?.closesIn;
    const casts = attacks.filter(({ attackRange }) => attackRange > 1);
    let walksUp = false;
    // How far it reaches this target: with the attacks content allows against it, asked each time, so a player who puts
    // on or takes off what a rule looks at changes the fight at once
    const rangeAgainst = (target: Actor): number => (walksUp ? 1 : farthestReach(usableAttacks(npc, target, attacks)));
    // How far from its spawn an NPC will pursue: its wander radius and a little, as the game defaults it
    const maxRange = details?.combat?.maxRange ?? npc.movementRadius + MAX_RANGE_BEYOND_WANDER;
    const speed = details?.offensiveStats?.speed || DEFAULT_NPC_SPEED;
    // A dragon that breathes from afar starts each fight keeping its distance
    const breathRange = details?.combat?.dragonfire?.range;
    if (breathRange !== undefined) {
        combatStateOf(npc).breathMode = 'range';
    }
    const keepingDistance = (target: Actor): boolean =>
        breathRange !== undefined && (combatStateOf(npc).breathMode === 'range' || mustBreatheFromAfar(npc, target));
    const attackAnimations = details?.combatAnimations?.attack;
    const animations = Array.isArray(attackAnimations) ? attackAnimations : attackAnimations !== undefined ? [attackAnimations] : [];

    return {
        reach: (attacker: Actor, target: Actor): boolean =>
            withinMeleeReach(attacker, target, keepingDistance(target) ? (breathRange ?? rangeAgainst(target)) : rangeAgainst(target)),

        approach: (attacker: Actor, target: Actor): Position[] =>
            rangeAgainst(target) === 1 && !keepingDistance(target) ? meleeApproachTiles(attacker, target) : [],

        pursuit: 'direct',

        holds: (attacker: Actor, target: Actor): boolean => {
            const interest = details?.combat?.losesInterestBeyond;
            if (interest !== undefined && distanceToFootprint(target, attacker) > interest) {
                return false;
            }
            // The target has led the NPC too far from home: it lets go and goes back to what it was doing, asked
            // every tick whether it can get at the target or not, so one held off behind a fence gives up too. One
            // that shoots keeps a target as far as its max range and its attack range together, as the game does.
            // A fight content started carries a leash of its own, from where it began
            const leash = combatStateOf(npc).leash;
            const home = leash ?? npc.initialPosition;
            const reachFromHome = leash?.range ?? maxRange;
            const dx = Math.abs(target.position.x - home.x);
            const dy = Math.abs(target.position.y - home.y);
            // A dragon keeping its distance reaches as far as its breath, and Elvarg wherever she is
            const reach = keepingDistance(target) || breathesByPlace(npc) ? (breathRange ?? rangeAgainst(target)) : rangeAgainst(target);
            if (reach > 1) {
                return Math.max(dx, dy) <= reachFromHome + reach;
            }
            return Math.max(dx, dy) <= reachFromHome + 1 && !(dx === reachFromHome + 1 && dy === reachFromHome + 1);
        },

        check: (attacker: Actor, target: Actor): 'attack' | 'wait' | 'end' => {
            // Hurt enough, it runs rather than fights
            if (shouldRetreat(npc)) {
                retreat(npc, target);
                return 'end';
            }
            if (!inMultiwayArea(npc.position) && !details?.combat?.ignoresSingleWay && !combatStateOf(npc).besideOthers) {
                // Single-way combat: a target someone else is fighting, NPC or player, is left alone
                if (underAttackBy(target).some(other => other !== attacker)) {
                    return 'end';
                }
                // And an NPC another player has just hit holds its target without swinging
                if (underAttackBy(attacker).some(other => other !== target && other.type === 'player')) {
                    return 'wait';
                }
            }
            if (keepsTruce(npc, target)) {
                return 'wait';
            }
            // Rolled when its turn has come, which it keeps: it strikes as soon as it is there
            const ready = npc.tickQueue.currentTick >= combatStateOf(npc).nextAttackTick;
            if (closesIn?.instead && !walksUp && ready && random() < closesIn.instead) {
                walksUp = true;
                return withinMeleeReach(npc, target) ? 'attack' : 'wait';
            }
            return 'attack';
        },

        speed: (): number => speed,

        perform: async (attacker: Actor, target: Actor): Promise<void> => {
            // Content may make this turn something else, as a boss's special
            const replaced: { with: NpcAttackReplacement | null } = { with: null };
            const action: NpcAttackAction = {
                npc,
                target,
                replace: (perform, options = {}) => {
                    replaced.with = { perform, speed: options.speed };
                },
            };
            await npc.actionPipeline.call('npc_attack', action);
            if (replaced.with) {
                await replaced.with.perform();
                if (replaced.with.speed !== undefined) {
                    combatStateOf(npc).nextAttackTick = npc.tickQueue.currentTick + replaced.with.speed;
                }
                return;
            }
            // Of the ways it attacks, one that reaches: the reach check that let this turn through found one
            const attack = chooseAttack(npc, target, closesIn && !walksUp ? casts : attacks) ?? attacks[0];
            if (closesIn && !walksUp) {
                walksUp = random() < closesIn.after;
            }
            if (attack.say) {
                npc.say(attack.say);
            }
            if (attack.type === 'magic') {
                attacker.playAnimation(attack.animation ?? (animations.length > 0 ? animations[0] : CAST_ANIMATION));
                // A cast's sounds are its spell's; an attack may name its own as well (Steelwill's cast, as captured)
                playAttackSound(npc, target, attack.sound, attack.soundRadius, attack.soundDelay);
                playLaunch(npc, attack, attack.projectile?.profile ?? SPELL, CAST_HEIGHT);
                await Promise.all(areaTargets(npc, target, attack).map(each => castSpell(npc, each, attack)));
                return;
            }
            // A dragon that keeps its distance breathes, and may close in for the next turn; up close it may back
            // off again, and breathes on some of its turns instead of biting
            if (breathRange !== undefined && isPlayer(target)) {
                const state = combatStateOf(npc);
                if (breathesByPlace(npc)) {
                    state.breathMode = withinMeleeReach(npc, target) ? 'melee' : 'range';
                    breathesFrom(npc, state.breathMode === 'range');
                } else if (mustBreatheFromAfar(npc, target)) {
                    state.breathMode = 'range';
                }
                if (state.breathMode === 'range') {
                    breatheFromAfar(npc, target);
                    if ((breathesByPlace(npc) || withinMeleeReach(npc, target)) && random() < BREATH_CLOSES_IN) {
                        state.breathMode = 'melee';
                    }
                    return;
                }
                if (!breathesByPlace(npc) && random() < BREATH_BACKS_OFF) {
                    state.breathMode = 'range';
                }
            }
            if (isPlayer(target) && breathesThisTurn(npc, target)) {
                breathe(npc, target);
                return;
            }
            if (attack.animation !== undefined) {
                attacker.playAnimation(attack.animation);
            } else if (animations.length > 0) {
                attacker.playAnimation(animations[randomBetween(0, animations.length - 1)]);
            }
            playAttackSound(npc, target, attack.sound ?? npcSoundsOf(npc).attack, attack.soundRadius, attack.soundDelay);
            if (attack.type === 'ranged') {
                playLaunch(npc, attack, rangedProfileOf(attack), LAUNCH_HEIGHT);
                await Promise.all(areaTargets(npc, target, attack).map(each => shoot(npc, each, attack)));
                return;
            }
            const hit = await resolveMelee(attacker, target, npcMeleeRoll(npc, attack.attackType));
            hit.poison = details?.combat?.poisonSeverity;
            sendHit(target, hit);
            showBlock(target, 0, attack.targetAnimation);
            if (attack.along && random() < attack.along.chance) {
                attacker.playAnimation(attack.along.animation ?? CAST_ANIMATION);
                await castSpell(npc, target, attack.along);
            }
        },

        ended: (): void => {
            // Back to whatever the NPC was doing (wandering, or walking home), unless it is running or can do nothing
            if (!isRetreating(npc) && !combatStateOf(npc).laidLow) {
                npc.resumeWandering();
            }
        },
    };
};
