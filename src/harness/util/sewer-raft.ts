import { VALVES } from '@plugins/quests/hazeel-cult/sewers';
import type { Walker } from './walker/walker';

/** The five sewer valves of Ardougne, from west to east, and how their player goes from one to the next and down to Clivet's cave. */
export const VALVES_AT = [
    { valve: 2844, x: 2562, y: 3247 },
    { valve: 2845, x: 2572, y: 3263 },
    { valve: 2846, x: 2585, y: 3245 },
    { valve: 2847, x: 2597, y: 3263 },
    { valve: 2848, x: 2611, y: 3242 },
] as const;

export const turnsValvesRight = async (walker: Walker): Promise<void> => {
    for (const { valve, x, y } of VALVES_AT) {
        await walker.go(x, y, 1);
        const way = VALVES[valve];
        const said = (await walker.use(valve, way === 'left' ? 'Turn-left' : 'Turn-right', { near: { x, y } })).join(' ');
        expect(said).toContain(`You turn the large metal valve to the ${way}.`);
    }
};
export const goesToCave = async (walker: Walker): Promise<void> => {
    await walker.go(2587, 3237);
    await walker.use('Cave entrance', 'Enter');
    await walker.step(2);
    expect(walker.at).toEqual({ x: 2570, y: 9682, level: 0 });
};
export const leavesCave = async (walker: Walker): Promise<void> => {
    await walker.use('Stairs', 'Climb-up');
    await walker.step(2);
    expect(walker.at).toEqual({ x: 2587, y: 3237, level: 0 });
};
export const boardsRaft = (walker: Walker, x: number, y: number): Promise<string[]> => walker.use('Raft', 'Board', { near: { x, y } });
