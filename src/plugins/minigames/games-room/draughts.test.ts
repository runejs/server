import { type Move, SIDE, make, movesOf, setOut, whyNot } from './draughts';
import type { Board, Seat } from './match';

/** A board as the second sees it: their men o and kings O at the foot, the first's x and X. */
const boardOf = (...rows: string[]): Board =>
    [...rows.join('')].map(piece =>
        piece === '.' ? null : { seat: (piece.toLowerCase() === 'x' ? 0 : 1) as Seat, crowned: piece !== piece.toLowerCase() },
    );
const EMPTY = '........';
const at = (row: number, column: number): number => row * SIDE + column;
const tos = (moves: Move[]): number[] => moves.map(({ to }) => to).sort((a, b) => a - b);

describe('the board of Draughts', () => {
    it('is set out with twelve each on the dark squares', () => {
        const men = (seat: Seat) => setOut().flatMap((piece, square) => (piece?.seat === seat ? [square] : []));
        // Lost City 377, init_draughts_boardsetup
        expect(men(0)).toEqual([1, 3, 5, 7, 8, 10, 12, 14, 17, 19, 21, 23]);
        expect(men(1)).toEqual([40, 42, 44, 46, 49, 51, 53, 55, 56, 58, 60, 62]);
        expect([movesOf(setOut(), 0).length, movesOf(setOut(), 1).length]).toEqual([7, 7]);
    });

    it('lets a man go forwards only, and a king back too', () => {
        const rows = [EMPTY, EMPTY, EMPTY, '..x.....', EMPTY, EMPTY, EMPTY, EMPTY];
        expect(tos(movesOf(boardOf(...rows), 0))).toEqual([at(4, 1), at(4, 3)]);
        rows[3] = '..o.....';
        expect(tos(movesOf(boardOf(...rows), 1))).toEqual([at(2, 1), at(2, 3)]);
        rows[3] = '..O.....';
        expect(tos(movesOf(boardOf(...rows), 1))).toEqual([at(2, 1), at(2, 3), at(4, 1), at(4, 3)]);
    });

    it('has a piece taken that can be taken', () => {
        const board = boardOf(EMPTY, EMPTY, EMPTY, '...x....', '..o...o.', EMPTY, EMPTY, EMPTY);
        const moves = movesOf(board, 1);
        expect(moves).toEqual([{ from: at(4, 2), to: at(2, 4), takes: at(3, 3) }]);
        expect(whyNot(board, 1, at(4, 6), at(3, 7))).toBe('There is a piece you must take!');
        expect(make(board, moves[0])).toEqual({ crowns: false, goesOn: false });
        expect(board.filter(Boolean)).toHaveLength(2);
    });

    it('takes neither over the edge nor what has another behind it', () => {
        expect(movesOf(boardOf(EMPTY, EMPTY, EMPTY, 'x......x', '.o....o.', EMPTY, EMPTY, EMPTY), 1).some(({ takes }) => takes)).toBe(
            false,
        );
        expect(movesOf(boardOf(EMPTY, EMPTY, '....x...', '...x....', '..o.....', EMPTY, EMPTY, EMPTY), 1).some(({ takes }) => takes)).toBe(
            false,
        );
    });

    it('goes on with the same piece while it can take', () => {
        const board = boardOf(EMPTY, '...x....', EMPTY, '...x....', '..o...o.', EMPTY, EMPTY, EMPTY);
        expect(make(board, movesOf(board, 1)[0])).toEqual({ crowns: false, goesOn: true });
        expect(whyNot(board, 1, at(4, 6), at(3, 7), at(2, 4))).toBe('You must use the same piece!');
    });

    it('crowns a man at the far end, and the turn is over there', () => {
        // Back over the other it could go on, were it not crowned just now
        const board = boardOf(EMPTY, '.x.x....', '....o...', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY);
        expect(make(board, movesOf(board, 1)[0])).toEqual({ crowns: true, goesOn: false });
        expect(board[at(0, 2)]).toEqual({ seat: 1, crowned: true });
    });

    it('has each side begin from its own far side, for whom the clock moves', () => {
        // The first sees the board turned round: the same move to either
        const [first, second] = [movesOf(setOut(), 0)[0], movesOf(setOut(), 1)[0]];
        expect([SIDE * SIDE - 1 - first.from, SIDE * SIDE - 1 - first.to]).toEqual([second.from, second.to]);
    });

    it('has no move for a side that is shut in', () => {
        expect(movesOf(boardOf(EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '..x.....', '.x......', 'o.......'), 1)).toEqual([]);
    });

    it.each([
        ["That's your opponents piece!", at(2, 1), at(3, 0)],
        ["You can't take your own piece!", at(6, 1), at(4, 3)],
        ["There's a piece in the way!", at(5, 4), at(3, 6)],
        ['Illegal move!', at(5, 4), at(5, 5)],
        ['Illegal move!', at(6, 1), at(7, 0)],
    ])('says %s', (words, from, to) => {
        const board = boardOf(EMPTY, EMPTY, '.x......', '......x.', '.....x..', '..o.o...', '.o......', EMPTY);
        expect(whyNot(board, 1, from, to)).toBe(words);
    });
});
