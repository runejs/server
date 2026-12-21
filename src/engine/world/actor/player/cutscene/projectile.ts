import type { WorldStep } from './schema';

type ProjectileStep = Extract<WorldStep, { projectile: unknown }>['projectile'];

/** Client cycles of 20 ms in a tick of 600. */
export const CYCLES_PER_TICK = 30;
/**
 * How high a projectile flies when the step does not say, in units of 4 above the ground: about chest height. A
 * stand-in, not a sourced number; Lost City's scripts give theirs per call (content-377
 * skill_combat/scripts/projectile.rs2:1-5).
 */
export const PROJECTILE_HEIGHT = 43;
/** The slope and start offset when the step does not say: `sendProjectile`'s own defaults, a spell's. */
export const PROJECTILE_SLOPE = 16;
export const PROJECTILE_OFFSET = 64;

/** What the projectile packet carries for a step, in the client's units. */
export interface ProjectileFlight {
    startHeight: number;
    endHeight: number;
    /** Client cycles before it sets off. */
    delay: number;
    /** The client cycle it lands on, counted from when it is sent: the packet's "speed" (client Projectile.java:45). */
    duration: number;
    slope: number;
    offset: number;
}

/**
 * A projectile step's numbers as the packet sends them. The client starts it at its delay and lands it at its
 * duration, both counted from the cycle the packet arrives (client CreateProjectileMessageHandler.java:23), sets it
 * off at a `slope` of 256ths of a turn and starts it `offset` world units from its tile toward the target
 * (Projectile.java:92-101): RuneScript's peak and arc. Without them: no delay, `ticks` (one) of flight, slope 16 and
 * offset 64.
 */
export const projectileFlight = (projectile: ProjectileStep): ProjectileFlight => {
    const delay = projectile.delay ?? 0;
    return {
        startHeight: projectile.startHeight ?? PROJECTILE_HEIGHT,
        endHeight: projectile.endHeight ?? PROJECTILE_HEIGHT,
        delay,
        duration: projectile.duration ?? delay + (projectile.ticks ?? 1) * CYCLES_PER_TICK,
        slope: projectile.slope ?? PROJECTILE_SLOPE,
        offset: projectile.offset ?? PROJECTILE_OFFSET,
    };
};
