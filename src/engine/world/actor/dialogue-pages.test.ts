import { dialoguePages } from './dialogue';

describe('a line longer than the chatbox', () => {
    const lines = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`);

    it('fits one page up to four lines', () => {
        expect(dialoguePages(lines(4))).toEqual([lines(4)]);
    });

    it('goes on over further pages of four, nothing dropped', () => {
        expect(dialoguePages(lines(9))).toEqual([lines(4), lines(8).slice(4), ['line 9']]);
    });
});
