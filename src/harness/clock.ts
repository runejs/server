export interface Observation {
    tick: number;
    type: string;
    [field: string]: unknown;
}

export interface Advance {
    tick: number;
    observations: Observation[];
}

export interface UntilOptions {
    observation: string;
    where?: Record<string, unknown>;
    maxTicks: number;
}

export interface Until extends Advance {
    matched: boolean;
    ticksElapsed: number;
}

/**
 * The scene's clock, however it is driven: by the harness in lockstep, or by a server ticking on its own.
 */
export interface Clock {
    readonly tick: number;
    advance(ticks?: number): Promise<Advance>;
    until(options: UntilOptions): Promise<Until>;
}

export const observationMatches = (observation: Observation, options: UntilOptions): boolean => {
    if (observation.type !== options.observation) {
        return false;
    }
    if (!options.where) {
        return true;
    }
    return Object.entries(options.where).every(([key, value]) => observation[key] === value);
};

/**
 * Advances one tick at a time until an observation of the given type (and fields) appears, or the budget is spent.
 * `ticksElapsed` is the number that makes a good hard assertion afterwards.
 */
export const advanceUntil = async (step: () => Promise<Advance>, options: UntilOptions): Promise<Until> => {
    const observations: Observation[] = [];
    let tick = 0;
    for (let elapsed = 1; elapsed <= options.maxTicks; elapsed++) {
        const advance = await step();
        tick = advance.tick;
        observations.push(...advance.observations);
        if (advance.observations.some(observation => observationMatches(observation, options))) {
            return { matched: true, ticksElapsed: elapsed, tick, observations };
        }
    }
    return { matched: false, ticksElapsed: options.maxTicks, tick, observations };
};
