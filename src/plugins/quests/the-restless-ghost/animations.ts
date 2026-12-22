/**
 * The 2006 rework's own animations, as the 435 cache has them (Jagex's names from the OSRS game values), and how long
 * each runs: its frames' lengths summed, in client cycles of 20 ms, rounded up to whole 600 ms ticks. The lengths are
 * the cache's (animations.test.ts reads them back from it); nothing else says how long these moments last.
 */
const CYCLES_PER_TICK = 30;

export const ticksOf = (cycles: number): number => Math.ceil(cycles / CYCLES_PER_TICK);

/** restless_ghost_appear: 12 frames, 44 cycles. */
export const GHOST_APPEAR = 4019;
export const GHOST_APPEAR_CYCLES = 44;

/**
 * restless_ghost_vanish: 14 frames over 52 cycles, then a last frame held for 10,000 cycles, which keeps the ghost
 * gone until it is taken out of the world.
 */
export const GHOST_VANISH = 4018;
export const GHOST_VANISH_CYCLES = 52;

/** restless_skeleton_get_up: 15 frames, 64 cycles. */
export const SKELETON_GET_UP = 4017;
export const SKELETON_GET_UP_CYCLES = 64;

/** restless_ghost_travel_spotanim: model 14997, animated by restless_ghost_travel (4020: 17 frames, 36 cycles). */
export const WHIRLWIND = 668;
export const WHIRLWIND_SEQUENCE = 4020;
export const WHIRLWIND_CYCLES = 36;
