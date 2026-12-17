import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { projectileLockOn } from '@engine/world/actor/util';

/**
 * How far away a player still sees the projectile: the client's view of the map.
 */
const VIEW_DISTANCE = 15;

/**
 * Client cycles in a game tick.
 */
export const CYCLES_PER_TICK = 30;

/**
 * How a projectile flies, as 2004scape's projectile procs take it (skill_combat/scripts/projectile.rs2): it leaves
 * `delay` cycles after the attack at `startHeight` (the client multiplies heights by four), `offset` units out from
 * the start along its line, arcs at `slope`, and comes down to `endHeight` `length + distance × step` cycles later.
 */
export interface ProjectileProfile {
    startHeight: number;
    endHeight: number;
    delay: number;
    slope: number;
    length: number;
    offset: number;
    step: number;
}

/** Arrows and bolts from a bow or crossbow (player_ranged.rs2). */
export const ARROW: ProjectileProfile = { startHeight: 40, endHeight: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5 };

/** Thrown weapons, and every NPC's ranged attack (player_ranged.rs2, npc_combat_ranged.rs2). */
export const THROWN: ProjectileProfile = { startHeight: 40, endHeight: 36, delay: 32, slope: 15, length: 0, offset: 11, step: 5 };

/** The strike, bolt, blast and wave spells and Curse (magic.dbtable). */
export const SPELL: ProjectileProfile = { startHeight: 43, endHeight: 31, delay: 51, slope: 16, length: -5, offset: 64, step: 10 };

/** A dragon's fire blast from afar (elvarg.rs2, king_black_dragon.rs2). */
export const DRAGONFIRE: ProjectileProfile = { ...SPELL, startHeight: 92 };

/**
 * Spells whose projectile flies otherwise, as their magic.dbtable rows have it: the other curses and Iban Blast leave
 * lower, the binding spells come down to the ground, Crumble Undead flies low and slow. Spells 2004scape does not
 * have (the Ancient Magicks, Magic Dart) fly as a strike does.
 */
const SPELL_PROFILES: Record<string, ProjectileProfile> = {
    'rs:confuse': { ...SPELL, startHeight: 36 },
    'rs:weaken': { ...SPELL, startHeight: 36 },
    'rs:enfeeble': { ...SPELL, startHeight: 36 },
    'rs:stun': { ...SPELL, startHeight: 36 },
    'rs:vulnerability': { ...SPELL, startHeight: 36 },
    'rs:iban_blast': { ...SPELL, startHeight: 36 },
    'rs:bind': { ...SPELL, startHeight: 45, endHeight: 0 },
    'rs:snare': { ...SPELL, startHeight: 45, endHeight: 0 },
    'rs:entangle': { ...SPELL, startHeight: 45, endHeight: 0 },
    'rs:crumble_undead': { startHeight: 31, endHeight: 31, delay: 46, slope: 16, length: 0, offset: 64, step: 5 },
};

export const spellProfile = (spellKey: string | undefined): ProjectileProfile => (spellKey && SPELL_PROFILES[spellKey]) || SPELL;

/**
 * How many client cycles after the attack a projectile of this profile lands, `distance` tiles away.
 */
export const flightCycles = (profile: ProjectileProfile, distance: number): number =>
    profile.delay + profile.length + distance * profile.step;

/**
 * The ticks until a hit carried by a projectile lands: the whole ticks of its flight, as 2004scape queues it.
 */
export const flightTicks = (cycles: number): number => Math.floor(cycles / CYCLES_PER_TICK);

/**
 * Shows every player in view a projectile flying from the attacker to the target as the profile says, locked on to
 * the target so the client follows it if it moves. Returns the cycles until it lands, which the impact graphic
 * waits for and the hit's delay is counted from.
 */
export const fireProjectile = (attacker: Actor, target: Actor, graphic: number, distance: number, profile: ProjectileProfile): number => {
    const from = attacker.position;
    const lockon = projectileLockOn(target);
    const duration = flightCycles(profile, distance);
    for (const viewer of activeWorld.findNearbyPlayers(from, VIEW_DISTANCE * 2 + 1, attacker.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            target.position.x - from.x,
            target.position.y - from.y,
            graphic,
            profile.startHeight,
            profile.endHeight,
            duration,
            lockon,
            profile.delay,
            profile.slope,
            profile.offset,
        );
    }
    return duration;
};
