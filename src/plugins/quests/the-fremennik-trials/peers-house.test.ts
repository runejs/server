import { RIDDLES as ASKED } from './peer';
import { RIDDLES, pours } from './peers-house';

describe("Peer's house", () => {
    it('has as many riddles as he picks from', () => {
        expect(RIDDLES).toHaveLength(ASKED);
    });

    /** "My first is in mage, but not in wizard", of all but the lines that play with words: "in 'I'", "not at all", "underground". */
    it.each(RIDDLES)('%s is what its letters say', (answer, letters) => {
        const lines = letters.split('\n');
        expect(lines).toHaveLength(answer.length);
        lines.forEach((line, place) => {
            const inThis = /(?:is|second|third|first) (?:is )?in (?:the |a |an )?'?(\w+)/i.exec(line)?.[1];
            if (inThis) {
                expect(inThis.toUpperCase()).toContain(answer[place]);
            }
        });
    });

    it('measures four fifths of a bucket with a jug of three', () => {
        const FIFTHS = 5;
        const THIRDS = 3;
        const filled = pours(FIFTHS, 0, THIRDS);
        expect(filled).toEqual({ from: 2, into: 3 });
        const rest = pours(filled.from, 0, THIRDS);
        expect(rest).toEqual({ from: 0, into: 2 });
        expect(pours(FIFTHS, rest.into, THIRDS)).toEqual({ from: 4, into: 3 });
    });

    it('spills nothing', () => {
        for (let from = 0; from <= 5; from++) {
            for (let into = 0; into <= 3; into++) {
                const after = pours(from, into, 3);
                expect(after.from + after.into).toBe(from + into);
                expect(after.into).toBeLessThanOrEqual(3);
            }
        }
    });
});
