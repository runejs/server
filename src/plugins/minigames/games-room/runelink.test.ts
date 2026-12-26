import type { Board, Seat } from './match';
import { COLUMNS, ROWS, emptyBoard, fallsTo, fourOf, isFull } from './runelink';

/** A board as it looks: the first's runes as x, the second's as o. */
const boardOf = (...rows: string[]): Board => {
    const board = emptyBoard();
    rows.forEach((row, up) =>
        [...row].forEach((rune, column) => {
            if (rune !== '.') {
                board[(ROWS - rows.length + up) * COLUMNS + column] = { seat: (rune === 'x' ? 0 : 1) as Seat, crowned: false };
            }
        }),
    );
    return board;
};

describe('the board of Runelink', () => {
    it('lets a rune fall to the lowest free place of its column', () => {
        const board = boardOf('x......', 'o......');
        expect(fallsTo(board, 0)).toBe(3 * COLUMNS);
        expect(fallsTo(board, 1)).toBe(5 * COLUMNS + 1);
        expect(fallsTo(boardOf('x', 'o', 'x', 'o', 'x', 'o'), 0)).toBeUndefined();
    });

    it.each([
        ['across', ['...xxxx']],
        ['upwards', ['x', 'x', 'x', 'x']],
        ['slantwise to the right', ['...x', '..xo', '.xoo', 'xooo']],
        ['slantwise to the left', ['x...', 'ox..', 'oox.', 'ooox']],
    ])('has four in a row %s', (_way, rows) => {
        expect(fourOf(boardOf(...rows), 0)).toHaveLength(4);
        expect(fourOf(boardOf(...rows), 1)).toBeUndefined();
    });

    it.each([
        ['three', ['xxx.xxx']],
        ['a row that goes on round the edge', ['.....xx', 'xx.....']],
        ['a slant that goes on round the edge', ['.....x.', '......x', 'x......', '.x.....']],
        ['one of the other among them', ['xxoxx..']],
    ])('has no four in %s', (_what, rows) => {
        expect(fourOf(boardOf(...rows), 0)).toBeUndefined();
    });

    it('is full when no column has room', () => {
        expect(isFull(boardOf(...Array.from({ length: ROWS }, () => 'xoxoxox')))).toBe(true);
        expect(isFull(boardOf('.oxoxox', ...Array.from({ length: ROWS - 1 }, () => 'xoxoxox')))).toBe(false);
    });
});
