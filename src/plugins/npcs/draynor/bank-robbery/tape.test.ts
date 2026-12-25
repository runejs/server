import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import type { ActorStep, Step } from '@engine/world/actor/player/cutscene/schema';
import { MARKET_GUARD, THIEF, marketFight } from './market-fight';
import { TAPE_LENGTH, robberyTape } from './tape';

/** Rolls that go through the numbers given, over and over. */
const rolling = (...rolls: number[]): (() => number) => {
    let next = 0;
    return () => rolls[next++ % rolls.length];
};
const STANDS = { [THIEF]: { x: 1, y: 2 }, [MARKET_GUARD]: { x: 1, y: 1 } };
const of = (steps: Step[], actor: string): ActorStep[] =>
    steps.filter((step): step is ActorStep => 'actor' in step && step.actor === actor);

describe('the tape of the bank robbery', () => {
    it.each([
        ['nobody is hurt', rolling(0)],
        ['every swing lands hardest', rolling(0.999)],
        ['it varies', rolling(0.1, 0.7, 0.95, 0.3, 0.62)],
    ])('can be played however the fight by the market goes: %s', (_, random) => {
        const tape = robberyTape(random);
        expect(cutsceneProblems(tape)).toEqual([]);
        expect(tape.length).toBe(TAPE_LENGTH);
    });

    it('has the fight go on to the end when neither falls', () => {
        const steps = marketFight(rolling(0), STANDS, TAPE_LENGTH);
        expect(Math.max(...of(steps, THIEF).map(step => step.at))).toBeGreaterThan(155);
        expect(steps.some(step => 'groundItem' in step)).toBe(false);
    });

    it('takes what each swing does off the bar, and buries whoever has none left', () => {
        // The thief's blows land hardest, the guard's never
        const steps = marketFight(rolling(0.999, 0), STANDS, TAPE_LENGTH);
        const fallen = [THIEF, MARKET_GUARD].filter(actor => of(steps, actor).some(step => step.despawn));
        expect(fallen).toHaveLength(1);
        const bars = of(steps, fallen[0]).flatMap(step => (step.hit ? [step.hit] : []));
        expect(bars.map(hit => hit.left)).toEqual([...bars.map(hit => hit.left)].sort((a, b) => b - a));
        expect(bars[bars.length - 1].left).toBe(0);
        const died = of(steps, fallen[0]).find(step => step.despawn)!.at;
        expect(Math.max(...steps.map(step => step.at))).toBe(died);
        expect(steps).toContainEqual({ at: died, groundItem: { add: { item: 'rs:bones', at: STANDS[fallen[0]] } } });
    });
});
