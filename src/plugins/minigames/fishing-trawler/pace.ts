import { randomBetween } from '@engine/util/rng';
import { serverConfig } from '@server/game/game-server';

/**
 * The pace of a trip: ten minutes (Jagex's manual, article 1980), which Lost City 377 reckons every five ticks.
 *
 * UNVERIFIED (MF-171): how fast it leaks and how many leaks there are at once. Lost City calls its own odds a "complete guess". A film that shows a trip
 * from end to end, with its water, would settle them.
 * UNVERIFIED (MF-172): how often the net rips and how often a fish comes: Lost City's, the fish reckoned by its authors from one film (Yzu2wp2hJOw, 24 March 2007:
 * 1,697 fish, twenty for each). THAT IS MOST LIKELY TOO MANY for October 2006: Jagex raised the catch on 20 March 2007, four days before that film ("Increased
 * quantity of fish caught", the OSRS wiki). By how much nobody says, neither Jagex's manual nor tip.it's guide has a number, and so it is left. The counter on a film
 * from before that day would settle it: KnnwpHjwG7A (29 September 2006), whose text alone is here, unreadable.
 */
export const RECKONED_EVERY = 5;
export const RECKONINGS = 200;
export const RECKONINGS_A_MINUTE = 20;

export const once = (in_: number): boolean => randomBetween(0, in_ - 1) === 0;

/** From here on everybody is in the flooded boat, until there is no more water at all; and here it sinks. */
export const FLOODS_AT = 30;
export const SINKS_AT = 100;

const MOST_LEAKS = 9;
export const mostLeaks = (crew: number): number => Math.min(3 * crew + 1, serverConfig?.fishingTrawlerMostLeaks ?? MOST_LEAKS);
export const leaksOnceIn = (crew: number): number => Math.max(Math.floor(32 / crew), 2);
export const NET_RIPS_ONCE_IN = 16;
export const A_FISH_ONCE_IN = 10;
export const MURPHY_FEELS_ONCE_IN = 5;
