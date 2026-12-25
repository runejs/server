import { longToString, stringToLong, wrapText } from './strings';

/** Every character 1 wide, so a line's width is its visible length. */
jest.mock('@server/game/game-server', () => ({
    filestore: { fontStore: { getFontByName: () => ({ getCharWidth: () => 1 }), getFontById: () => ({ getCharWidth: () => 1 }) } },
}));

const visible = (line: string): string => line.replace(/<[^<>]*>/g, '');
/** Whether each line's colour tags open and close in pairs, nothing closed that the line did not open. */
const balanced = (line: string): boolean => {
    let open = 0;
    for (const [, tag] of line.matchAll(/<([^<>]*)>/g)) {
        open += tag.startsWith('/') ? -1 : 1;
        if (open < 0) {
            return false;
        }
    }
    return open === 0;
};

describe('wrapText', () => {
    it('keeps two spaces inside a line, and none at the start or the end of one', () => {
        expect(wrapText('a voice.....  Ladies', 40)).toEqual(['a voice.....  Ladies']);
        expect(wrapText('a voice.....  Ladies and', 15)).toEqual(['a voice.....', 'Ladies and']);
    });

    it('breaks at spaces, every line narrower than the width (a line reaching it breaks)', () => {
        const lines = wrapText('the quick brown fox jumps over the lazy dog', 12);
        expect(lines.map(visible)).toEqual(['the quick', 'brown fox', 'jumps over', 'the lazy', 'dog']);
    });

    it('never starts a line with a closing tag when a red name ends in a full stop at the break', () => {
        // "Leela." reaches the width right after the name's closing tag: the case that crashed the client's drawing
        const lines = wrapText('speak to the spy <col=800000>Leela</col>. She is near the village', 23);
        expect(lines.every(balanced)).toBe(true);
        expect(lines.some(line => line.startsWith('</'))).toBe(false);
        expect(lines.map(visible).join(' ')).toBe('speak to the spy Leela. She is near the village');
    });

    it('carries a colour across a break, closing it on one line and opening it on the next', () => {
        const lines = wrapText('<col=800000>a long red phrase that wraps</col> then plain', 10);
        expect(lines.every(balanced)).toBe(true);
        expect(lines[0].startsWith('<col=800000>')).toBe(true);
        expect(lines[1].startsWith('<col=800000>')).toBe(true);
        expect(lines.map(visible).join(' ')).toBe('a long red phrase that wraps then plain');
    });
});

describe('a name packed into a long', () => {
    it('comes back whole, up to the twelve characters a name may have', () => {
        for (const name of ['a', 'zezima', 'some_scammer', 'zzzzzzzzzzz', '999999999999']) {
            expect(longToString(stringToLong(name))).toBe(name);
        }
    });
});
