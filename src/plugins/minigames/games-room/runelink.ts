import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Begin } from './challenge';
import { GAMES } from './games';
import { type Board, type GameSet, Match, type Seat, matchOf } from './match';

/**
 * Runelink: "The first player to connect 4 Runes either diagonally, horizontally, or vertically wins the game" (Jagex's manual, article 1978, 2 November
 * 2006). Seven columns of six; a rune falls to the lowest free place of its column. The words are Lost City 377's (boardgames_runelink.rs2), by way of Old
 * School. It asks for a full board before it asks for four in a row, so that the last rune of all could not win: that is taken for a slip.
 */
export const COLUMNS = 7;
export const ROWS = 6;
const FOUR = 4;
/** Fewer runes than this on the board, and a rank does not move (Lost City 377). */
const IN_EARNEST = 4;

const WINDOW = 36;
const FIRST_COLUMN = 118;

export const RUNELINK: GameSet = {
    game: GAMES.runelink,
    table: 4653,
    columns: COLUMNS,
    turned: false,
    play: {
        widgetId: WINDOW,
        names: [67, 76],
        runes: [135, 136],
        board: 112,
        turn: 99,
        sandGlass: 89,
        flash: 111,
        square: 35,
        move: 117,
        draw: 113,
        outcome: 125,
        offerDraw: [95, 96],
    },
    end: { widgetId: 39, names: [67, 76], runes: [104, 105], board: 90, outcome: 95, why: 106, rank: 107 },
};
export const COLUMN_BUTTONS = Array.from({ length: COLUMNS }, (_, column) => FIRST_COLUMN + column);

export const emptyBoard = (): Board => Array.from({ length: COLUMNS * ROWS }, () => null);

/** Where a rune put into a column comes to rest, or nothing if the column is full. */
export const fallsTo = (board: Board, column: number): number | undefined => {
    for (let row = ROWS - 1; row >= 0; row--) {
        const square = row * COLUMNS + column;
        if (!board[square]) {
            return square;
        }
    }
    return undefined;
};

const WAYS = [
    [1, 0],
    [0, 1],
    [1, 1],
    [-1, 1],
];

/** Four of a player's runes in a row, if there are any. */
export const fourOf = (board: Board, seat: Seat): number[] | undefined => {
    for (let square = 0; square < board.length; square++) {
        const [column, row] = [square % COLUMNS, Math.floor(square / COLUMNS)];
        for (const [right, down] of WAYS) {
            const [lastColumn, lastRow] = [column + right * (FOUR - 1), row + down * (FOUR - 1)];
            if (lastColumn < 0 || lastColumn >= COLUMNS || lastRow >= ROWS) {
                continue;
            }
            const squares = Array.from({ length: FOUR }, (_, step) => square + step * (down * COLUMNS + right));
            if (squares.every(each => board[each]?.seat === seat)) {
                return squares;
            }
        }
    }
    return undefined;
};

export const isFull = (board: Board): boolean => board.every(Boolean);

const drop = (match: Match, board: Board, seat: Seat, column: number): void => {
    if (match.turn !== seat) {
        match.refuse(seat, 'It is not your turn!');
        return;
    }
    const square = fallsTo(board, column);
    if (square === undefined) {
        match.refuse(seat, 'This column is full!');
        return;
    }
    board[square] = { seat, crowned: false };
    match.showMove(seat, square, 'rs:sound/runelink_bottom');
    const four = fourOf(board, seat);
    four?.forEach(each => {
        board[each] = { seat, crowned: true };
    });
    match.boardChanged();
    if (four) {
        match.finish({ winner: seat, why: 'Player got four in a row!' });
    } else if (isFull(board)) {
        match.finish({ winner: null, why: 'All columns were full.' });
    } else {
        match.nextTurn();
    }
};

/** Runs of Runelink going on, by their match: the board is the click's to find. */
const boards = new WeakMap<Match, Board>();

export const beginRunelink: Begin = (terms, asker, taker) => {
    const match = Match.begin(RUNELINK, terms, asker, taker);
    if (!match) {
        return;
    }
    const board = emptyBoard();
    boards.set(match, board);
    match.start({
        board,
        inEarnest: () => board.filter(Boolean).length >= IN_EARNEST,
        // "one of your pieces will be automatically moved": into any column that has room
        moveFor: seat => {
            const open = Array.from({ length: COLUMNS }, (_, column) => column).filter(column => fallsTo(board, column) !== undefined);
            drop(match, board, seat, open[randomBetween(0, open.length - 1)]);
        },
    });
};

/** A click on a column of the board. */
export const clickColumn = (player: Player, button: number): void => {
    const match = matchOf(player);
    const board = match && boards.get(match);
    if (match && board) {
        drop(match, board, match.seatOf(player), button - FIRST_COLUMN);
    }
};
