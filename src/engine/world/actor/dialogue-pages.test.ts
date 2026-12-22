import { Emote, dialoguePages, emoteAnimation } from './dialogue';

describe('a line longer than the chatbox', () => {
    const lines = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`);

    it('fits one page up to four lines', () => {
        expect(dialoguePages(lines(4))).toEqual([lines(4)]);
    });

    it('goes on over further pages of four, nothing dropped', () => {
        expect(dialoguePages(lines(9))).toEqual([lines(4), lines(8).slice(4), ['line 9']]);
    });
});

describe('the chathead moods', () => {
    it('has an animation for every mood said over one to four lines', () => {
        for (const emote of Object.values(Emote).filter(each => each !== Emote.NONE)) {
            for (const lines of [1, 2, 3, 4]) {
                expect(emoteAnimation(emote, lines)).toBeGreaterThan(0);
            }
        }
    });

    it('keeps the head still for NONE alone, whatever the lines', () => {
        expect([1, 2, 3, 4].map(lines => emoteAnimation(Emote.NONE, lines))).toEqual([-1, -1, -1, -1]);
    });

    it('plays the very sad (bored) face, which once named a key the table did not have and sent animation 0', () => {
        expect([1, 2, 3, 4].map(lines => emoteAnimation(Emote.VERY_SAD, lines))).toEqual([562, 563, 564, 565]);
    });
});
