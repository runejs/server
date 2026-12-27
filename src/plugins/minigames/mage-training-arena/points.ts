import type { Player } from '@engine/world/actor/player/player';
import { refreshHat } from './hat';

/** The arena's four rooms, each with Pizazz Points of its own. */
export type Kind = 'telekinetic' | 'alchemist' | 'enchantment' | 'graveyard';
export type Points = Record<Kind, number>;

/** The most of each that a Progress Hat holds (Jagex's manual, article 2334, 9 December 2006); twice as many since 8 May 2024. */
export const MOST: Points = { telekinetic: 4_000, alchemist: 8_000, enchantment: 16_000, graveyard: 4_000 };

/** What the arena keeps with the player, in their own save. */
interface Kept {
    points: Points;
    /** The Entrance Guardian has given them a hat: he and the Rewards Guardian know them. */
    known?: boolean;
    /** Mazes solved since they last had the bonus for five: "if you log out or leave the area you can continue where you left off" (2334). */
    mazes?: number;
    /** The maze they had last, which is not the one they get next. */
    lastMaze?: number;
    /** They are in a maze, for as long as they have not come out: one whose game ends there is saved at the entrance. */
    inMaze?: boolean;
    /** Coins the Alchemists' Playground owes them, for as long as they have not been paid. */
    coins?: number;
}

const KEY = 'mageTrainingArena';
const none = (): Points => ({ telekinetic: 0, alchemist: 0, enchantment: 0, graveyard: 0 });

export const keptOf = (player: Player): Kept => (player.savedMetadata[KEY] ??= { points: none() }) as Kept;

export const pointsOf = (player: Player): Readonly<Points> => keptOf(player).points;

/** Adds points as far as the hat holds them, and gives how many that was. */
export const earn = (player: Player, kind: Kind, amount: number): number => {
    const { points } = keptOf(player);
    const before = points[kind];
    points[kind] = Math.min(MOST[kind], before + amount);
    refreshHat(player, points);
    return points[kind] - before;
};

/** Takes points away, as many as there are. */
export const lose = (player: Player, kind: Kind, amount: number): void => {
    const { points } = keptOf(player);
    points[kind] = Math.max(0, points[kind] - amount);
    refreshHat(player, points);
};

/** "If you should choose to destroy your Pizazz Progress Hat, you will also lose all your Pizazz Points" (2334). */
export const loseAll = (player: Player): void => {
    keptOf(player).points = none();
    refreshHat(player, none());
};
