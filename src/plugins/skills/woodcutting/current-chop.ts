import type { Player } from '@engine/world/actor/player/player';

/**
 * Which chop is the player's current one. A new chop supersedes the last, and a loop that finds itself
 * superseded stops at its next check instead of chopping alongside the new one.
 *
 * The old way was a zero-tick STRONG request at the start of every chop, which cleared the previous loop's
 * weak wait but cost a whole tick before the first swing, on top of the tick the walk-to task takes to notice
 * arrival. This costs nothing; the tick queue's own replacement of a running action (the interaction slot in
 * TIMING-PIPELINES-PROPOSAL.md) can take over when it lands.
 */
const generations = new WeakMap<Player, number>();

export const startChop = (player: Player): number => {
    const generation = (generations.get(player) ?? 0) + 1;
    generations.set(player, generation);
    return generation;
};

export const isCurrentChop = (player: Player, generation: number): boolean => generations.get(player) === generation;
