import type { Player } from '@engine/world/actor/player/player';
import { ALL_GAMES, type BoardGame, type GameKey } from './games';

/** "You start off at rank 1000" (Jagex's manual, article 1978, 2 November 2006). */
const FIRST_RANK = 1000;
/** What a rank stays between (Lost City 377). */
const LEAST_RANK = 1;
const MOST_RANK = 60_000;

/** What two of the same rank stake, and the most and the least anybody does. */
const EVEN_STAKE = 50;
const MOST_STAKE = 100;
const LEAST_STAKE = 1;
/** So many ranks between them move the stake by one. */
const RANKS_A_POINT = 16;

type Ranks = Partial<Record<GameKey, number>>;
const ranksOf = (player: Player): Ranks => (player.savedMetadata.boardGameRanks as Ranks | undefined) ?? {};

export const rankOf = (player: Player, { key }: BoardGame): number => ranksOf(player)[key] ?? FIRST_RANK;

const setRank = (player: Player, game: BoardGame, rank: number): void => {
    player.savedMetadata.boardGameRanks = { ...ranksOf(player), [game.key]: Math.max(LEAST_RANK, Math.min(MOST_RANK, rank)) };
    player.outgoingPackets.updateClientConfig(game.rankVarp, rankOf(player, game));
};

export const showRanks = (player: Player): void =>
    ALL_GAMES.forEach(game => player.outgoingPackets.updateClientConfig(game.rankVarp, rankOf(player, game)));

/**
 * What the loser hands the winner: "When playing someone of a much lower level you will stake a lot, but the other player will stake very little"
 * (Jagex's manual, article 1978).
 *
 * UNVERIFIED (GR-1): the sum is Lost City 377's (calculate_rank_change). A film of 2006 or 2007 of a ranked game between two of unlike rank, with "Rank
 * change" in view, would settle it.
 */
export const stakeOf = (loser: number, winner: number): number =>
    Math.max(LEAST_STAKE, Math.min(MOST_STAKE, EVEN_STAKE + Math.trunc((loser - winner) / RANKS_A_POINT)));

/** Moves the stake from the loser to the winner, both at once, and says how much it was. */
export const settle = (game: BoardGame, winner: Player, loser: Player): number => {
    const [won, lost] = [rankOf(winner, game), rankOf(loser, game)];
    const stake = stakeOf(lost, won);
    setRank(winner, game, won + stake);
    setRank(loser, game, lost - stake);
    return stake;
};
