import { TickErrors } from './tick-errors';

describe('the log of what goes wrong in a tick', () => {
    const fault = (words: string): Error => new Error(words);
    let lines: string[];
    let errors: TickErrors;
    beforeEach(() => {
        lines = [];
        errors = new TickErrors(line => lines.push(line));
    });

    it('has the first of an error in full: the tick, whose turn it was, and the stack', () => {
        errors.report('NPC rs:goblin at 3222,3218,0', fault('no target'), 12);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain('Tick 12, NPC rs:goblin at 3222,3218,0 failed: Error: no target');
        expect(lines[0]).toContain('tick-errors.test.ts');
    });

    it('has ten minutes of twenty NPCs failing every tick in eleven lines, with the count and a few of the names', () => {
        for (let tick = 0; tick < 1000; tick++) {
            // An error's stack takes a fifth of a millisecond: with a thousand NPCs this was three minutes
            for (let npc = 0; npc < 20; npc++) {
                errors.report(`NPC ${npc}`, fault(`no target ${tick}`), tick);
            }
            errors.tickDone(tick + 1);
        }
        expect(lines).toHaveLength(11);
        expect(lines[1]).toContain('1999 more times since tick 0');
        expect(lines[1]).toContain('NPC 1; NPC 2; NPC 3; NPC 4; NPC 5; last NPC 19');
    });

    it('has another error in full at once, and the same one in full again once it has stopped for a minute', () => {
        const other = (): Error => new TypeError('something else');
        errors.report('player a', fault('no target'), 1);
        errors.report('player b', other(), 1);
        expect(lines).toHaveLength(2);
        errors.tickDone(101);
        errors.report('player c', fault('no target'), 150);
        expect(lines).toHaveLength(3);
        expect(lines[2]).toContain('Tick 150, player c failed');
    });
});
