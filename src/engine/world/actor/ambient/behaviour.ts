import { random } from '@engine/util/rng';

/**
 * A range a mood must fall in, on the -1 (sour) to 1 (cheerful) scale.
 */
export interface MoodRange {
    min?: number;
    max?: number;
}

/**
 * What has to be true for an edge or a dialogue option to be taken. Every condition on an edge must hold.
 */
export type Condition =
    | { playersWithin: number }
    | { noPlayersWithin: number }
    | { partnerWithin: number; who?: string[] }
    | { mood: MoodRange }
    | { notSince: string; ticks: number }
    | { since: string; ticks: number }
    | { after: string }
    | { before: string }
    | { hour: { from: number; to: number } }
    | { said: string }
    | { notSaid: string };

/**
 * One way onward, with its odds among the ways whose conditions hold.
 */
export interface Weighted<T> {
    to: T;
    weight: number;
    when?: Condition[];
    /**
     * Ticks that must pass after this way is taken before it can be taken again.
     */
    cooldown?: number;
}

/**
 * What conditions are answered against: the actor's surroundings and memory, and the conversation in progress.
 */
export interface ConditionContext {
    playersWithin(tiles: number): number;
    partnerWithin(tiles: number, who?: string[]): boolean;
    readonly mood: number;
    /**
     * Ticks since the named mark was last set; `Infinity` if never.
     */
    ticksSince(mark: string): number;
    /**
     * The hour of the game day, 0 to 24, or `null` when the world keeps no clock.
     */
    readonly hour: number | null;
    /**
     * Whether a beat with this tag has been spoken in the conversation in progress.
     */
    said(tag: string): boolean;
}

/**
 * Whether an hour falls in a range; a range whose end is before its start wraps midnight.
 */
export const hourWithin = (hour: number, range: { from: number; to: number }): boolean =>
    range.from <= range.to ? hour >= range.from && hour < range.to : hour >= range.from || hour < range.to;

export const holds = (condition: Condition, context: ConditionContext): boolean => {
    if ('playersWithin' in condition) {
        return context.playersWithin(condition.playersWithin) > 0;
    }
    if ('noPlayersWithin' in condition) {
        return context.playersWithin(condition.noPlayersWithin) === 0;
    }
    if ('partnerWithin' in condition) {
        return context.partnerWithin(condition.partnerWithin, condition.who);
    }
    if ('mood' in condition) {
        const { min = Number.NEGATIVE_INFINITY, max = Number.POSITIVE_INFINITY } = condition.mood;
        return context.mood >= min && context.mood <= max;
    }
    if ('notSince' in condition) {
        return context.ticksSince(condition.notSince) >= condition.ticks;
    }
    if ('since' in condition) {
        return context.ticksSince(condition.since) < condition.ticks;
    }
    if ('after' in condition) {
        return context.ticksSince(condition.after) !== Number.POSITIVE_INFINITY;
    }
    if ('before' in condition) {
        return context.ticksSince(condition.before) === Number.POSITIVE_INFINITY;
    }
    if ('hour' in condition) {
        return context.hour !== null && hourWithin(context.hour, condition.hour);
    }
    if ('said' in condition) {
        return context.said(condition.said);
    }
    return !context.said(condition.notSaid);
};

/**
 * Remembers when each way was last taken, for cooldowns. Keyed by the way itself, which is a stable piece of data.
 */
export class Cooldowns {
    private readonly taken = new Map<object, number>();

    public ready(way: Weighted<unknown>, now: number): boolean {
        const last = this.taken.get(way);
        return way.cooldown === undefined || last === undefined || now - last >= way.cooldown;
    }

    public take(way: Weighted<unknown>, now: number): void {
        this.taken.set(way, now);
    }
}

/**
 * Chooses among the ways whose conditions hold and whose cooldowns have passed, by weight, through the seeded
 * random source. Returns `null` when none can be taken.
 */
export const pick = <T>(
    ways: Weighted<T>[],
    context: ConditionContext,
    cooldowns: Cooldowns,
    now: number,
    roll: () => number = random,
): Weighted<T> | null => {
    const open = ways.filter(
        way => way.weight > 0 && cooldowns.ready(way, now) && (way.when ?? []).every(condition => holds(condition, context)),
    );
    const total = open.reduce((sum, way) => sum + way.weight, 0);
    if (total <= 0) {
        return null;
    }

    let remaining = roll() * total;
    for (const way of open) {
        remaining -= way.weight;
        if (remaining < 0) {
            cooldowns.take(way, now);
            return way;
        }
    }

    const last = open[open.length - 1];
    cooldowns.take(last, now);
    return last;
};
