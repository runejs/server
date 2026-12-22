import type { Circus } from '@jest/types';
import NodeEnvironment from 'jest-environment-node';

/**
 * How much longer than it asks for a scene may take. A scene waits by the game's ticks, so its limits only end one that
 * hangs, but they are written for an idle machine: with others testing beside it, a scene that is fine ran out of them.
 * RUNEJS_SCENE_PATIENCE sets another factor, such as 1 on a machine of its own.
 */
const PATIENCE = Number(process.env.RUNEJS_SCENE_PATIENCE) || 4;

const patiently = (timed: { timeout?: number | null }): void => {
    if (timed.timeout) {
        timed.timeout *= PATIENCE;
    }
};

const stretch = (block: Circus.DescribeBlock): void => {
    block.hooks.forEach(patiently);
    for (const child of block.children) {
        if (child.type === 'describeBlock') {
            stretch(child);
        } else {
            patiently(child);
        }
    }
};

/** Runs a scene test with each of its own time limits, and jest's, multiplied by {@link PATIENCE}. */
export default class PatientEnvironment extends NodeEnvironment {
    public handleTestEvent(event: Circus.Event | Circus.AsyncEvent, state: Circus.State): void {
        if (event.name === 'run_start') {
            state.testTimeout *= PATIENCE;
            stretch(state.rootDescribeBlock);
        }
    }
}
