import { ARROW, BOLT, DRAGONFIRE, type ProjectileProfile, SPELL, THROWN } from '@engine/config/projectile-profiles';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { isNpc, projectileLockOn } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { npcDetailsOf } from './npc-details';
import { footprintOf, gapsBetween } from './reach';

export { ARROW, BOLT, DRAGONFIRE, SPELL, THROWN, type ProjectileProfile };

/**
 * How far away a player still sees the projectile: the client's view of the map.
 */
const VIEW_DISTANCE = 15;

/**
 * Client cycles in a game tick.
 */
export const CYCLES_PER_TICK = 30;

/** The three that hold: Lost City 377's, and 116 of 143 recorded, set out at cycle 75 and there at 46 and ten a tile. */
const HOLDING: ProjectileProfile = { ...SPELL, startHeight: 45, endHeight: 0, delay: 75, length: -29 };

/**
 * Spells whose projectile flies otherwise, as their magic.dbtable rows have it: the other curses and Iban Blast leave
 * lower, the binding spells come down to the ground, Crumble Undead flies low and slow. The Ancient Magicks (2005, not in
 * 2004scape) fly in a strike's time and curve in the recordings, the ice, blood and shadow spells down to the ground.
 *
 * UNVERIFIED (CB-37): the flights of Blood Rush, as the other blood spells', and of Magic Dart, as a strike's. Neither is recorded; a
 * recording of each cast from two distances would settle them.
 */
const SPELL_PROFILES: Record<string, ProjectileProfile> = {
    'rs:confuse': { ...SPELL, startHeight: 36 },
    'rs:weaken': { ...SPELL, startHeight: 36 },
    'rs:enfeeble': { ...SPELL, startHeight: 36 },
    'rs:stun': { ...SPELL, startHeight: 36 },
    'rs:vulnerability': { ...SPELL, startHeight: 36 },
    'rs:iban_blast': { ...SPELL, startHeight: 36 },
    'rs:bind': HOLDING,
    'rs:snare': HOLDING,
    'rs:entangle': HOLDING,
    'rs:crumble_undead': { startHeight: 31, endHeight: 31, delay: 46, slope: 16, length: 0, offset: 64, step: 5 },
    ...Object.fromEntries(
        ['ice_rush', 'ice_burst', 'ice_barrage', 'blood_rush', 'blood_blitz', 'shadow_rush', 'shadow_blitz'].map(spell => [
            `rs:${spell}`,
            { ...SPELL, endHeight: 0 },
        ]),
    ),
    // Tele Block (2005, not in 2004scape), from five live OSRS casts: the same 85 cycles at one, five and six tiles
    'rs:tele_block': { startHeight: 43, endHeight: 31, delay: 46, slope: 16, length: 39, offset: 64, step: 0 },
};

export const spellProfile = (spellKey: string | undefined): ProjectileProfile => (spellKey && SPELL_PROFILES[spellKey]) || SPELL;

/**
 * The tile a projectile leaves from. A player's, and an NPC's by default, is its south-west tile (2004scape's
 * `npc_coord`). An NPC configured `centre` leaves from the tile `floor((size - 1) / 2)` in from it: the centre for odd
 * sizes, and for even ones the tile south-west of it, as live captures put Graardor's (size 4) at +(1, 1) in 58 smashes
 * of 62 (435's projectile starts on a tile). `centre_toward_target` is `floor(size / 2)` in, and from there one tile
 * toward the target on each axis it is off: the King Black Dragon's script (377 king_black_dragon.rs2:54-76), and every
 * recorded breath of the steel and iron dragons (59) and skeletal wyverns (20).
 */
// UNVERIFIED (CB-85): the skeletal wyverns', the Chaos Elemental's and General Graardor's. OSRS moved where a shot at a big monster ends in
// June 2025 (revision 231), and these three are recorded after that alone (20, 9 and 83 shots). Where one starts did not move for any of the
// seven kinds recorded on both sides (5,953 shots before, 2,393 after). A recording of one of the three from before June 2025, or a film, settles it.
export const projectileOrigin = (attacker: Actor, target: Actor): Position => {
    const from = attacker.position;
    const origin = isNpc(attacker) ? npcDetailsOf(attacker)?.combat?.projectileOrigin : undefined;
    if (!origin || origin === 'south_west') {
        return from;
    }
    const size = footprintOf(attacker);
    if (origin === 'centre') {
        const half = Math.floor((size - 1) / 2);
        return new Position(from.x + half, from.y + half, from.level);
    }
    const x = from.x + Math.floor(size / 2);
    const y = from.y + Math.floor(size / 2);
    return new Position(x + Math.sign(target.position.x - x), y + Math.sign(target.position.y - y), from.level);
};

/**
 * How many tiles a projectile flies: between the nearest edges of attacker and target, wherever on the attacker it
 * leaves from. So land all 4,231 recorded shots of Ket-Zek, Tok-Xil, Jad, the Kalphite Queen, the steel and iron dragons,
 * aberrant spectres, giant snails and the Chaos Elemental (OSRS), and none fits their south-west tile; but for Dagannoth
 * Supreme's and Prime's, which count from their south-west tile (359 of 359); an NPC's `projectile_distance` says so.
 */
export const flightDistance = (attacker: Actor, target: Actor): number => {
    const southWest = isNpc(attacker) && npcDetailsOf(attacker)?.combat?.projectileDistance === 'south_west';
    const { dx, dy } = gapsBetween(attacker, target, southWest ? 1 : footprintOf(attacker));
    return Math.max(dx, dy);
};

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
 * The tick a player's arrow, bolt or thrown weapon lands: a tick after its flight's whole ticks, OSRS's processing tick,
 * as a player's spell does. Recorded (plans/server/review/combat-hits.md HQ-5/HQ-6, 226 + 240 shots): arrows and bolts
 * at +(2 + ⌊(3 + d) / 6⌋), thrown weapons at +(2 + ⌊d / 6⌋), which the flights here give with the extra tick.
 */
export const PLAYER_RANGED_EXTRA_TICKS = 1;
export const playerShotTicks = (profile: ProjectileProfile, distance: number): number =>
    flightTicks(flightCycles(profile, distance)) + PLAYER_RANGED_EXTRA_TICKS;

/** Shows every player in view a projectile flying from one tile to another, on to whatever it is locked on, landing in so many cycles. */
export const showProjectile = (
    { from, to, lockon, instanceId }: { from: Position; to: Position; lockon: number; instanceId: string },
    graphic: number,
    duration: number,
    profile: ProjectileProfile,
): void => {
    for (const viewer of activeWorld.findNearbyPlayers(from, VIEW_DISTANCE * 2 + 1, instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            to.x - from.x,
            to.y - from.y,
            graphic,
            profile.startHeight,
            profile.endHeight,
            duration,
            lockon,
            profile.delay,
            Array.isArray(profile.slope) ? randomBetween(profile.slope[0], profile.slope[1]) : profile.slope,
            profile.offset,
        );
    }
};

/**
 * Shows every player in view a projectile flying from the attacker's origin to the target as the profile says,
 * locked on to the target so the client follows it if it moves. Returns the cycles until it lands, which the impact
 * graphic waits for and the hit's delay is counted from.
 */
export const fireProjectile = (attacker: Actor, target: Actor, graphic: number, distance: number, profile: ProjectileProfile): number => {
    const from = projectileOrigin(attacker, target);
    const duration = flightCycles(profile, distance);
    showProjectile(
        { from, to: target.position, lockon: projectileLockOn(target), instanceId: attacker.instance.instanceId },
        graphic,
        duration,
        profile,
    );
    return duration;
};
