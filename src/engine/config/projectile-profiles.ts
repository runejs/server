/**
 * How a projectile flies, as configs name it: a profile by key, or every value given.
 *
 * The fields are those of 2004scape's projectile procs (skill_combat/scripts/projectile.rs2) and of an OSRS capture,
 * and each maps onto the 435 projectile packet (`OutboundPacketHandler.sendProjectile`) as follows:
 *
 * | config           | profile        | 435 packet                                                             |
 * |------------------|----------------|------------------------------------------------------------------------|
 * | `start_height`   | `startHeight`  | start height, one unsigned byte; the client multiplies it by 4         |
 * | `end_height`     | `endHeight`    | end height, one unsigned byte; the client multiplies it by 4           |
 * | `delay`          | `delay`        | the launch cycle, an unsigned short, in 20 ms client cycles            |
 * | `length`         | `length`       | flight base: with `step` it makes the packet's end cycle (below)       |
 * | `step`           | `step`         | flight per tile: end cycle = `delay + length + distance × step`        |
 * | `slope`          | `slope`        | the arc's start slope, one unsigned byte; `[min, max]` draws one per   |
 * |                  |                | launch (Graardor's rock, 8 to 23 in captures)                          |
 * | `offset`         | `offset`       | how far along its line it starts, one unsigned byte, in client units   |
 * | `launch_height`  | `launchHeight` | not in this packet: the height of the attacker's own launch graphic,   |
 * |                  |                | sent with that graphic in the actor's update                           |
 * | `launch_delay`   | `launchDelay`  | not in this packet: that graphic's delay in client cycles (0 unset)    |
 *
 * What 435 cannot hold: heights are whole multiples of 4 client units up to 1020 (a captured height is divided by 4
 * and must come out whole, 0 to 255); slope and offset 0 to 255; the end cycle (`delay + length + distance × step`)
 * at most 65535. A capture with a fractional or larger value has to be rounded into these before it is configured.
 */
export interface ProjectileProfile {
    startHeight: number;
    endHeight: number;
    delay: number;
    /** One slope, or the least and most a launch draws from. */
    slope: number | [number, number];
    length: number;
    offset: number;
    step: number;
    /** The height of the attacker's own launch graphic; the attack's default when unset. */
    launchHeight?: number;
    /** The delay of that graphic, in client cycles; none when unset. */
    launchDelay?: number;
}

/** A profile as a config writes it. */
export interface ProjectileProfileConfig {
    start_height: number;
    end_height: number;
    delay: number;
    slope: number | [number, number];
    length: number;
    offset: number;
    step: number;
    launch_height?: number;
    launch_delay?: number;
}

/** Arrows and bolts from a bow or crossbow (player_ranged.rs2). */
export const ARROW: ProjectileProfile = { startHeight: 40, endHeight: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5 };

/**
 * A crossbow's bolt: an arrow's flight, lower and flatter. Some 7,000 recorded in OSRS of players', and Karil's own the same.
 */
export const BOLT: ProjectileProfile = { ...ARROW, startHeight: 38, slope: 5 };

/** Thrown weapons, and every NPC's ranged attack (player_ranged.rs2, npc_combat_ranged.rs2). */
export const THROWN: ProjectileProfile = { startHeight: 40, endHeight: 36, delay: 32, slope: 15, length: 0, offset: 11, step: 5 };

/** The strike, bolt, blast and wave spells and Curse (magic.dbtable). */
export const SPELL: ProjectileProfile = { startHeight: 43, endHeight: 31, delay: 51, slope: 16, length: -5, offset: 64, step: 10 };

/** A dragon's fire blast from afar (elvarg.rs2, king_black_dragon.rs2). */
export const DRAGONFIRE: ProjectileProfile = { ...SPELL, startHeight: 92 };

/** The profiles a config may name by key. */
export const NAMED_PROFILES: Record<string, ProjectileProfile> = {
    arrow: ARROW,
    bolt: BOLT,
    thrown: THROWN,
    spell: SPELL,
    dragonfire: DRAGONFIRE,
};

/** Where an NPC's projectiles leave from. */
export type ProjectileOrigin = 'south_west' | 'centre' | 'centre_toward_target';

export const PROJECTILE_ORIGINS: ProjectileOrigin[] = ['south_west', 'centre', 'centre_toward_target'];

/** What an NPC's shot counts its flight from: the edge of the NPC nearest the target, or its south-west tile. */
export type ProjectileDistance = 'edge' | 'south_west';

export const PROJECTILE_DISTANCES: ProjectileDistance[] = ['edge', 'south_west'];

const FIELDS: Array<[keyof ProjectileProfileConfig, number, number]> = [
    ['start_height', 0, 255],
    ['end_height', 0, 255],
    ['delay', 0, 65535],
    ['length', -65535, 65535],
    ['offset', 0, 255],
    ['step', 0, 65535],
];

/** What is wrong with a profile a config names or gives, for `where`; empty when nothing is. */
export const projectileProfileProblems = (profile: unknown, where: string): string[] => {
    if (typeof profile === 'string') {
        return NAMED_PROFILES[profile]
            ? []
            : [`${where} names projectile profile "${profile}"; known: ${Object.keys(NAMED_PROFILES).join(', ')}`];
    }
    if (typeof profile !== 'object' || profile === null) {
        return [`${where}'s projectile profile is neither a key nor a profile`];
    }
    const given = profile as Record<string, unknown>;
    const problems: string[] = [];
    for (const [field, least, most] of FIELDS) {
        const value = given[field];
        if (!Number.isInteger(value) || (value as number) < least || (value as number) > most) {
            problems.push(`${where}'s projectile profile needs ${field}, a whole number from ${least} to ${most}`);
        }
    }
    const byte = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 255;
    const slope = given.slope;
    if (!(byte(slope) || (Array.isArray(slope) && slope.length === 2 && slope.every(byte) && slope[0] <= slope[1]))) {
        problems.push(`${where}'s projectile profile needs slope, a whole number from 0 to 255 or [least, most] of them`);
    }
    for (const field of ['launch_height', 'launch_delay']) {
        const value = given[field];
        if (value !== undefined && (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 65535)) {
            problems.push(`${where}'s projectile profile has ${field}, which must be a whole number from 0 to 65535`);
        }
    }
    const known = new Set<string>([...FIELDS.map(([field]) => field), 'slope', 'launch_height', 'launch_delay']);
    for (const field of Object.keys(given).filter(field => !known.has(field))) {
        problems.push(`${where}'s projectile profile has ${field}, which is not a profile field`);
    }
    return problems;
};

/** A profile a config names or gives, as the combat code flies it; undefined for none or an invalid one. */
export const translateProjectileProfile = (profile: string | ProjectileProfileConfig | undefined): ProjectileProfile | undefined => {
    if (profile === undefined || projectileProfileProblems(profile, '').length > 0) {
        return undefined;
    }
    if (typeof profile === 'string') {
        return NAMED_PROFILES[profile];
    }
    return {
        startHeight: profile.start_height,
        endHeight: profile.end_height,
        delay: profile.delay,
        slope: profile.slope,
        length: profile.length,
        offset: profile.offset,
        step: profile.step,
        ...(profile.launch_height !== undefined ? { launchHeight: profile.launch_height } : {}),
        ...(profile.launch_delay !== undefined ? { launchDelay: profile.launch_delay } : {}),
    };
};
