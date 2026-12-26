import type { Player } from '@engine/world/actor/player/player';
import type { Begin } from './challenge';
import { GAMES } from './games';
import { type Board, type GameSet, Match, type Seat, across, matchOf } from './match';

/**
 * Draughts, by "standard rules apart from when no piece has been taken or moved in forty turns. In this case a draw is declared" (Jagex's manual, article
 * 1978, 2 November 2006): twelve each on the dark squares, one step slantwise forwards, "You must always take a jump", and a piece at the far end is a king,
 * which goes back too. The words are Lost City 377's (boardgames_draughts.rs2), by way of Old School.
 *
 * Its slips are not taken over: there a man may take a king of their own side, a clock stops for good at the first of two jumps, and one whose time is up may
 * go on taking with a piece just crowned, which they could not by hand.
 */
export const SIDE = 8;
const SQUARES = SIDE * SIDE;
const ROWS_OF_MEN = 3;
/** "Nothing happened for 40 moves." */
const IDLE_MOVES = 40;
/** Fewer turns than this, and a rank does not move (Lost City 377). */
const IN_EARNEST = 4;

const WINDOW = 32;
export const DRAUGHTS: GameSet = {
    game: GAMES.draughts,
    table: 4652,
    columns: SIDE,
    turned: true,
    play: {
        widgetId: WINDOW,
        names: [67, 76],
        runes: [119, 120],
        board: 113,
        turn: 98,
        sandGlass: 121,
        flash: 112,
        square: 32,
        move: 117,
        draw: 111,
        outcome: 118,
        offerDraw: [94, 95],
    },
    end: { widgetId: 35, names: [67, 76], runes: [105, 106], board: 92, outcome: 96, why: 107, rank: 108 },
};

const rowOf = (square: number): number => Math.floor(square / SIDE);
const columnOf = (square: number): number => square % SIDE;
const isDark = (square: number): boolean => (rowOf(square) + columnOf(square)) % 2 === 1;
/** Up the board for the second, as it is kept, and down it for the first. */
const forwards = (seat: Seat): number => (seat === 1 ? -1 : 1);
const farRow = (seat: Seat): number => (seat === 1 ? 0 : SIDE - 1);

/** Twelve each on the dark squares of three rows: the first's at the top, the second's at the foot. */
export const setOut = (): Board =>
    Array.from({ length: SQUARES }, (_, square) => {
        if (!isDark(square)) {
            return null;
        }
        const row = rowOf(square);
        return row < ROWS_OF_MEN ? { seat: 0, crowned: false } : row >= SIDE - ROWS_OF_MEN ? { seat: 1, crowned: false } : null;
    });

export interface Move {
    from: number;
    to: number;
    /** The square of the piece it takes. */
    takes?: number;
}

/** The free squares a piece could come to, if nothing had to be taken; and those behind a piece it could take. */
const reach = (board: Board, from: number): { steps: Move[]; jumps: Move[] } => {
    const piece = board[from];
    const steps: Move[] = [];
    const jumps: Move[] = [];
    if (!piece) {
        return { steps, jumps };
    }
    const at = (row: number, column: number): number | undefined =>
        row >= 0 && row < SIDE && column >= 0 && column < SIDE ? row * SIDE + column : undefined;
    const [row, column] = [rowOf(from), columnOf(from)];
    // As the player sees it: ahead and to the left first, and what is behind the other way round, which is Lost City 377's order
    const ahead = forwards(piece.seat);
    for (const down of piece.crowned ? [ahead, -ahead] : [ahead]) {
        for (const right of [down, -down]) {
            const next = at(row + down, column + right);
            const behind = at(row + 2 * down, column + 2 * right);
            if (next !== undefined && !board[next]) {
                steps.push({ from, to: next });
            } else if (next !== undefined && behind !== undefined && board[next]?.seat === across(piece.seat) && !board[behind]) {
                jumps.push({ from, to: behind, takes: next });
            }
        }
    }
    return { steps, jumps };
};

/** Every move a player has, from their own far side on: those that take, if there are any. */
export const movesOf = (board: Board, seat: Seat): Move[] => {
    const all = board.flatMap((piece, square) => (piece?.seat === seat ? [reach(board, square)] : []));
    if (seat === 0) {
        all.reverse();
    }
    const jumps = all.flatMap(each => each.jumps);
    return jumps.length ? jumps : all.flatMap(each => each.steps);
};

/** Makes a move, and says whether the same piece has another to take: a piece that has just been crowned has not. */
export const make = (board: Board, { from, to, takes }: Move): { crowns: boolean; goesOn: boolean } => {
    const piece = board[from]!;
    const crowns = !piece.crowned && rowOf(to) === farRow(piece.seat);
    board[from] = null;
    board[to] = { seat: piece.seat, crowned: piece.crowned || crowns };
    if (takes !== undefined) {
        board[takes] = null;
    }
    return { crowns, goesOn: takes !== undefined && !crowns && reach(board, to).jumps.length > 0 };
};

/** Why a move may not be, in the script's words and its order. */
export const whyNot = (board: Board, seat: Seat, from: number, to: number, mustGoOn?: number): string => {
    const piece = board[from];
    if (piece?.seat !== seat) {
        return "That's your opponents piece!";
    }
    if (mustGoOn !== undefined && mustGoOn !== from) {
        return 'You must use the same piece!';
    }
    if (reach(board, from).steps.some(step => step.to === to)) {
        return 'There is a piece you must take!';
    }
    const [down, right] = [rowOf(to) - rowOf(from), columnOf(to) - columnOf(from)];
    const over = board[from + (down * SIDE + right) / 2];
    if (Math.abs(right) === 2 && (piece.crowned ? Math.abs(down) === 2 : down === 2 * forwards(seat)) && over) {
        return over.seat === seat ? "You can't take your own piece!" : "There's a piece in the way!";
    }
    return 'Illegal move!';
};

/** How a game stands beside its board. */
interface Standing {
    /** The square of the piece that has taken one and must take another. */
    mustGoOn?: number;
    /** Turns that are over, and moves since a piece was last taken or crowned. */
    turns: number;
    idle: number;
}
const standings = new WeakMap<Match, Standing>();

const allowed = (board: Board, seat: Seat, { mustGoOn }: Standing): Move[] =>
    mustGoOn === undefined ? movesOf(board, seat) : reach(board, mustGoOn).jumps;

/** Makes one move of the player whose turn it is, and what follows from it. */
const play = (match: Match, standing: Standing, seat: Seat, move: Move): void => {
    const { board } = match;
    const { crowns, goesOn } = make(board, move);
    standing.idle = crowns || move.takes !== undefined ? 0 : standing.idle + 1;
    standing.mustGoOn = goesOn ? move.to : undefined;
    match.showMove(seat, move.to, 'rs:sound/chesspiece_move');
    if (crowns) {
        match.chairs.forEach(({ player }) => player.playSound('rs:sound/king'));
    }
    match.boardChanged();
    if (goesOn) {
        match.write(seat, DRAUGHTS.play.move, 'You can take another piece!');
        return;
    }
    standing.turns++;
    const other = across(seat);
    if (!board.some(piece => piece?.seat === other)) {
        match.finish({ winner: seat, why: 'Player took all pieces!' });
    } else if (standing.idle >= IDLE_MOVES) {
        match.finish({ winner: null, why: `Nothing happened for ${IDLE_MOVES} moves.` });
    } else if (!movesOf(board, other).length) {
        // UNVERIFIED (GR-5): that a side which cannot move has lost is the "standard rules" Jagex names; how the window said so is not known, and Lost City
        // 377 has the game stand still. A film of 2006 or 2007 of such an end would settle the words.
        match.finish({ winner: seat, why: 'Player could not move.' });
    } else {
        match.nextTurn();
    }
};

export const beginDraughts: Begin = (terms, asker, taker) => {
    const match = Match.begin(DRAUGHTS, terms, asker, taker);
    if (!match) {
        return;
    }
    const standing: Standing = { turns: 0, idle: 0 };
    standings.set(match, standing);
    match.start({
        board: setOut(),
        inEarnest: () => standing.turns >= IN_EARNEST,
        // "one of your pieces will be automatically moved": the first that can, and on while it takes
        moveFor: seat => {
            do {
                play(match, standing, seat, allowed(match.board, seat, standing)[0]);
            } while (standing.mustGoOn !== undefined);
        },
    });
};

/** A piece is dragged from one square of the window to another. */
export const drag = (player: Player, from: number, to: number): void => {
    const match = matchOf(player);
    const standing = match && standings.get(match);
    if (!match || !standing || Math.max(from, to) >= SQUARES) {
        return;
    }
    const seat = match.seatOf(player);
    if (match.turn !== seat) {
        match.refuse(seat, 'It is not your turn!');
        return;
    }
    const [square, target] = [match.squareAt(seat, from), match.squareAt(seat, to)];
    const move = allowed(match.board, seat, standing).find(each => each.from === square && each.to === target);
    if (move) {
        play(match, standing, seat, move);
    } else {
        match.refuse(seat, whyNot(match.board, seat, square, target, standing.mustGoOn));
    }
};
