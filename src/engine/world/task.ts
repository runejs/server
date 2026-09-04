import { activeWorld } from '@engine/world';

/**
 * Resolves after `ticks` more world ticks have completed.
 *
 * Time is counted in tick boundaries: a call made during tick N resolves at the boundary before tick N + `ticks`,
 * before that tick's actors run. Nothing here touches the wall clock, so a world that is stepped by hand advances
 * scheduled events exactly as a real-time one does.
 */
export const schedule = async (ticks: number): Promise<void> => {
    await activeWorld.ticks(ticks);
};
