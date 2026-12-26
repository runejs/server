import type { Player } from '@engine/world/actor/player/player';

/** "You can only have a maximum of 250 points" (Jagex's guide). */
export const MOST_POINTS = 250;

export const pointsOf = (player: Player): number => player.savedMetadata.voidKnightPoints ?? 0;

export const setPoints = (player: Player, points: number): void => {
    player.savedMetadata.voidKnightPoints = Math.max(0, Math.min(MOST_POINTS, points));
};

export const addPoint = (player: Player): void => setPoints(player, pointsOf(player) + 1);
