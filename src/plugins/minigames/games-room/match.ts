import type { CacheRef } from '@engine/config/cache-refs';
import { tabIndex } from '@engine/interface/interface-state';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { ItemContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { freeTileIn } from '@plugins/combat/core/squares';
import { online } from '@plugins/player/trade/trade';
import { setNoEventsRule } from '@plugins/random-events/core/events';
import { logger } from '@runejs/common';
import type { Subscription } from 'rxjs';
import { type Contestant, type Terms, setSeatedRule } from './challenge';
import { type BoardGame, GAMES, TIMES } from './games';
import { rankOf, settle } from './ranks';
import { type Table, freeTable, isSeat, takeTable } from './tables';

/**
 * A game between two at a table of the Games Room: whose turn it is and for how long, a draw offered, giving up, looking on, and the one end every way out of it
 * comes to. What a move is, is the game's own (runelink.ts, draughts.ts). By Lost City 377's boardgames_runelink.rs2 and boardgames_draughts.rs2, which are
 * alike in all of this; the words are theirs, by way of Old School. Jagex's page is article 1978 of his manual, 2 November 2006.
 *
 * Only what is on the board while both are there is kept: a server that stops ends every game with no rank moved.
 */
export type Seat = 0 | 1;
export const across = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** What lies on a square: whose it is, and whether crowned. */
export interface Piece {
    seat: Seat;
    crowned: boolean;
}
export type Board = (Piece | null)[];

/** The children of a game's window, by the 435 cache. */
export interface BoardWindow {
    widgetId: number;
    names: [number, number];
    runes: [number, number];
    board: number;
}
export interface PlayWindow extends BoardWindow {
    turn: number;
    sandGlass: number;
    /** What flashes on the square a piece has come to, and how wide a square is. */
    flash: number;
    square: number;
    /** What the game says to a move, and of a draw. */
    move: number;
    draw: number;
    outcome: number;
    offerDraw: number;
}
export interface EndWindow extends BoardWindow {
    outcome: number;
    why: number;
    rank: number;
}

/** How a game ended: who won, if anybody, and why. */
export interface Ending {
    winner: Seat | null;
    why: string;
}

/** What a game is played with: its windows, and the table that has it on it. */
export interface GameSet {
    game: BoardGame;
    play: PlayWindow;
    end: EndWindow;
    table: number;
    columns: number;
    /** Whether the one who took up the challenge sees the board from its other side. */
    turned: boolean;
}

/** One game of it: the board, and what the match asks of it. */
export interface Play {
    board: Board;
    /** Whether so much has been played that a rank may move. */
    inEarnest: () => boolean;
    /** Makes a move for one whose time is up. */
    moveFor: (seat: Seat) => void;
}

const FIRST_PIECE_BESIDE_NAME = 7096;
const FIRST_PIECE = 3881;
const FIRST_CROWNED = 3869;
/** What a rune beside a name is drawn at. */
const PIECE_SCALE = 72;

const SITS = scriptedStance(1351, 1351);
const SIT = 1351;
const PONDERS = [1352, 1353];
const MOVES = 1354;
const FLASH = 1355;
/** Somebody whose turn it is scratches their head or thinks, every five to nine ticks (Lost City 377, from Old School). */
const PONDERS_EVERY = [5, 9];
/** The sand-glass in the window, by the place of the time for a move; and none. */
const SAND_GLASS = [1358, 1359, 1360, 1361];

/** The tabs that go while one plays: those Lost City 377 takes away. */
const HIDDEN_TABS = ['combat', 'skills', 'quests', 'inventory', 'equipment', 'prayers', 'spells', 'emotes', 'settings'] as const;
/** Those who looked on see how it ended for so long. */
const LOOK_ON_TICKS = 15;

/** UNVERIFIED (GR-3): which jingles, taken by Jagex's names for them in Old School's list. A film of 2006 or 2007 of a game's end, heard, would settle it. */
const JINGLES = { won: 'rs:jingle_110', lost: 'rs:jingle_109', draw: 'rs:jingle_108' } as const;

interface Chair {
    player: Player;
    piece: number;
    at: Position;
    /** They have asked for a draw since the last move. */
    asksForDraw: boolean;
    closed: Subscription;
    offLogout: () => void;
}

const matches = new Map<Player, Match>();
export const matchOf = (player: Player): Match | undefined => matches.get(player);
/** The table is the same one in every private copy of the place: what is played on it is not. */
const atTables = new WeakMap<Player['instance'], Map<Table, Match>>();
export const matchAt = (instance: Player['instance'], table: Table): Match | undefined => atTables.get(instance)?.get(table);

setSeatedRule(player => matches.has(player));
// One cannot be called away from a board: the window is all there is to see, and leaving it is giving up
setNoEventsRule('board-games', player => matches.has(player));

export class Match {
    public readonly chairs: [Chair, Chair];
    public turn: Seat = 0;
    private readonly instance: Player['instance'];
    private play!: Play;
    private readonly lookers = new Map<Player, () => void>();
    private ticksLeft = 0;
    private pondersIn = 0;
    private over = false;

    /** Seats two for a game; nothing if every table is taken. */
    public static begin(set: GameSet, terms: Terms, asker: Contestant, taker: Contestant): Match | undefined {
        const table = takeTable(asker.player.instance, set.table);
        if (!table) {
            // UNVERIFIED (GR-4): the words, which Lost City 377 calls a guess too
            [asker, taker].forEach(({ player }) => player.sendMessage('All tables are currently full!'));
            return undefined;
        }
        return new Match(set, terms, [taker, asker], table);
    }

    private constructor(
        private readonly set: GameSet,
        private readonly terms: Terms,
        contestants: [Contestant, Contestant],
        private readonly table: Table,
    ) {
        this.instance = contestants[0].player.instance;
        atTables.set(this.instance, (atTables.get(this.instance) ?? new Map<Table, Match>()).set(table, this));
        const [first, second] = contestants.map(({ player, piece }, seat) => this.seat(player, piece, seat as Seat));
        this.chairs = [first, second];
    }

    /** Both sit down before the board, and one of them, by lot, moves first. */
    public start(play: Play): void {
        this.play = play;
        void this.run().catch(error => {
            logger.error(`A game of ${this.set.game.name} broke off.`);
            logger.error(error);
            this.breakOff();
        });
    }

    public get board(): Board {
        return this.play.board;
    }

    public get ended(): boolean {
        return this.over;
    }

    public seatOf(player: Player): Seat {
        return this.chairs[0].player === player ? 0 : 1;
    }

    private seat(player: Player, piece: number, seat: Seat): Chair {
        matches.set(player, this);
        return {
            player,
            piece,
            at: this.table.seats[seat],
            asksForDraw: false,
            // "Resign" and the window's close button both close it. The end has a window of its own, which can open when this one has gone
            closed: player.interfaceState.closed.subscribe(({ widget }) => {
                if (widget?.widgetId === this.set.play.widgetId) {
                    void schedule(1).then(() => this.resign(player));
                }
            }),
            offLogout: player.onLogout(() => (activeWorld.closing ? this.breakOff() : this.resign(player))),
        };
    }

    private sitDown(seat: Seat): void {
        const { player, at } = this.chairs[seat];
        player.jumpTo(at.copy());
        player.face(this.table.seats[across(seat)], true, false);
        player.overrideStance(SITS);
        player.playAnimation(SIT);
        player.outgoingPackets.setMinimapState(MinimapState.UNCLICKABLE);
        HIDDEN_TABS.forEach(tab => player.outgoingPackets.sendTabWidget(tabIndex[tab], null));
        const { play } = this.set;
        [play.turn, play.move, play.draw, play.outcome].forEach(child => this.write(seat, child, ''));
        this.fill(player, play);
        player.interfaceState.openWidget(play.widgetId, { slot: 'screen' });
    }

    /** Both names and runes, in one order for everybody; a rank only in a ranked game. */
    private fill(player: Player, window: BoardWindow, ranks = this.ranks()): void {
        this.chairs.forEach((chair, at) => {
            const name = this.terms.ranked ? `${chair.player.displayName} (${ranks[at]})` : chair.player.displayName;
            player.outgoingPackets.updateWidgetString(window.widgetId, window.names[at], name);
            player.outgoingPackets.setItemOnWidget(
                window.widgetId,
                window.runes[at],
                FIRST_PIECE_BESIDE_NAME + chair.piece - 1,
                PIECE_SCALE,
            );
        });
        this.showBoard(player, window);
    }

    /** Where one sees a square of the board. Whoever looks on sees it as the one who asked for the game does (Lost City 377). */
    private seenAt(player: Player, square: number): number {
        return this.set.turned && this.chairs[0].player === player ? this.board.length - 1 - square : square;
    }
    /** The square that one means by a place in their window. */
    public squareAt(seat: Seat, place: number): number {
        return this.seenAt(this.chairs[seat].player, place);
    }

    private ranks(): [number, number] {
        return [rankOf(this.chairs[0].player, this.set.game), rankOf(this.chairs[1].player, this.set.game)];
    }

    private showBoard(player: Player, { widgetId, board }: BoardWindow): void {
        const squares = new ItemContainer(this.board.length);
        this.board.forEach((piece, at) => {
            if (piece) {
                const first = piece.crowned ? FIRST_CROWNED : FIRST_PIECE;
                squares.set(this.seenAt(player, at), { itemId: first + this.chairs[piece.seat].piece - 1, amount: 1 }, false);
            }
        });
        player.outgoingPackets.sendUpdateAllWidgetItems({ widgetId, containerId: board }, squares);
    }

    /** Shows the board as it is now to both, and to those who look on. */
    public boardChanged(): void {
        this.chairs.forEach(({ player }) => this.showBoard(player, this.set.play));
        this.lookers.forEach((_, player) => this.showBoard(player, this.set.end));
    }

    /** A piece comes to a square: one's hand goes out, and both hear it and see where it is. */
    public showMove(seat: Seat, square: number, sound: CacheRef): void {
        const { widgetId, flash, square: width } = this.set.play;
        this.chairs[seat].player.playAnimation(MOVES);
        for (const { player } of this.chairs) {
            const place = this.seenAt(player, square);
            const [column, row] = [place % this.set.columns, Math.floor(place / this.set.columns)];
            player.playSound(sound);
            player.outgoingPackets.playWidgetAnimation(widgetId, flash, -1);
            player.outgoingPackets.moveWidgetChild(widgetId, flash, column * width, row * width);
            player.outgoingPackets.playWidgetAnimation(widgetId, flash, FLASH);
        }
    }

    /** Writes a line in one's window. */
    public write(seat: Seat, child: number, text: string): void {
        this.chairs[seat].player.outgoingPackets.updateWidgetString(this.set.play.widgetId, child, text);
    }

    /** What a move that may not be is told, with its sound; and the board as it is, for a client has moved a dragged piece itself. */
    public refuse(seat: Seat, words: string): void {
        this.showBoard(this.chairs[seat].player, this.set.play);
        this.write(seat, this.set.play.move, words);
        this.chairs[seat].player.playSound('rs:sound/column_full');
    }

    private startTurn(seat: Seat): void {
        this.turn = seat;
        this.ticksLeft = TIMES[this.terms.time].ticks;
        this.pondersIn = randomBetween(PONDERS_EVERY[0], PONDERS_EVERY[1]);
        const { widgetId, turn, sandGlass, move, draw } = this.set.play;
        const { displayName } = this.chairs[seat].player;
        this.chairs.forEach((chair, at) => {
            // "The next move" wipes what was said, and the offer of a draw with it
            chair.asksForDraw = false;
            this.write(at as Seat, turn, displayName);
            this.write(at as Seat, move, '');
            this.write(at as Seat, draw, '');
            // Off and on again: it runs from the start
            chair.player.outgoingPackets.playWidgetAnimation(widgetId, sandGlass, -1);
            chair.player.outgoingPackets.playWidgetAnimation(widgetId, sandGlass, SAND_GLASS[this.terms.time]);
        });
    }

    /** A move has been made and the game goes on: the other's turn. */
    public nextTurn(): void {
        this.startTurn(across(this.turn));
    }

    /** From the first look at the board to the end: whatever goes wrong in it lets both go. */
    private async run(): Promise<void> {
        for (const seat of [0, 1] as const) {
            this.sitDown(seat);
        }
        this.startTurn(randomBetween(0, 1) as Seat);
        this.write(this.turn, this.set.play.move, 'You move first!');
        while (!this.over) {
            await activeWorld.ticks(1);
            if (this.over) {
                return;
            }
            // Gone by some way of their own: a teleport
            const gone = this.chairs.find(({ player, at }) => !player.position.equals(at));
            if (gone) {
                this.resign(gone.player);
                return;
            }
            if (--this.ticksLeft <= 0) {
                this.play.moveFor(this.turn);
            } else if (--this.pondersIn <= 0) {
                this.pondersIn = randomBetween(PONDERS_EVERY[0], PONDERS_EVERY[1]);
                this.chairs[this.turn].player.playAnimation(PONDERS[randomBetween(0, 1)]);
            }
        }
    }

    /** One asks for a draw; when the other has asked already, it is one. */
    public offerDraw(player: Player): void {
        const seat = this.seatOf(player);
        const other = across(seat);
        if (this.over) {
            return;
        }
        if (this.chairs[other].asksForDraw) {
            this.finish({ winner: null, why: 'A draw was agreed.' });
            return;
        }
        this.chairs[seat].asksForDraw = true;
        this.write(seat, this.set.play.draw, 'Asking opponent for a draw...');
        this.write(other, this.set.play.draw, 'Your opponent asked for a draw.');
    }

    /** Giving up, closing the window, going away or out of the game: the other wins. */
    public resign(player: Player): void {
        this.finish({ winner: across(this.seatOf(player)), why: 'Player resigned.' });
    }

    /** Neither player's doing: nobody has won, and no rank moves. */
    private breakOff(): void {
        this.finish({ winner: null, why: '' }, false);
    }

    /** The one end of every game, once. */
    public finish({ winner, why }: Ending, counts = true): void {
        if (this.over) {
            return;
        }
        this.over = true;
        const ranks = this.ranks();
        const moved =
            counts && winner !== null && this.terms.ranked && this.play.inEarnest()
                ? settle(this.set.game, this.chairs[winner].player, this.chairs[across(winner)].player)
                : null;
        // Everything is let go of before anything is shown: a window closed here is no second end
        for (const { player, closed, offLogout } of this.chairs) {
            closed.unsubscribe();
            offLogout();
            matches.delete(player);
        }
        atTables.get(this.instance)?.delete(this.table);
        freeTable(this.instance, this.table, this.set.table);
        for (const seat of [0, 1] as const) {
            this.standUp(seat, { winner, why }, moved, ranks);
        }
        this.tellLookers({ winner, why });
    }

    private standUp(seat: Seat, { winner, why }: Ending, moved: number | null, ranks: [number, number]): void {
        const { player, at } = this.chairs[seat];
        if (!online(player)) {
            return;
        }
        player.interfaceState.closeAllSlots();
        player.overrideStance(null);
        player.stopAnimation();
        player.outgoingPackets.setMinimapState(MinimapState.NORMAL);
        HIDDEN_TABS.forEach(tab => player.setSidebarWidget(tabIndex[tab], player.sidebarWidget(tabIndex[tab])));
        if (player.position.equals(at)) {
            goesToTheRoomOf(player, this.set.game);
        }
        const { end } = this.set;
        this.fill(player, end, ranks);
        const [said, jingle] =
            winner === null
                ? (["It's a draw!", JINGLES.draw] as const)
                : winner === seat
                  ? (['You win!', JINGLES.won] as const)
                  : (['You lose!', JINGLES.lost] as const);
        const lines: [number, string][] = [
            [end.outcome, said],
            [end.why, why],
            [end.rank, moved === null ? '' : `Rank change: ${winner === seat ? '+' : '-'}${moved}`],
        ];
        lines.forEach(([child, text]) => player.outgoingPackets.updateWidgetString(end.widgetId, child, text));
        player.interfaceState.openWidget(end.widgetId, { slot: 'screen' });
        player.music.jingle(jingle);
    }

    /** Somebody clicks the table: they see the board, and every move on it, until they close it or it ends. */
    public lookOn(player: Player): void {
        // Nobody at a board of their own can click one, but a click can be made up: their window would go, and nothing would hear of it
        if (this.over || this.lookers.has(player) || matches.has(player)) {
            return;
        }
        const { end } = this.set;
        this.fill(player, end);
        [end.outcome, end.why, end.rank].forEach(child => player.outgoingPackets.updateWidgetString(end.widgetId, child, ''));
        player.interfaceState.openWidget(end.widgetId, { slot: 'screen' });
        const closed = player.interfaceState.closed.subscribe(({ widget }) => {
            if (widget?.widgetId === end.widgetId) {
                this.lookers.get(player)?.();
            }
        });
        const offLogout = player.onLogout(() => this.lookers.get(player)?.());
        this.lookers.set(player, () => {
            closed.unsubscribe();
            offLogout();
            this.lookers.delete(player);
        });
    }

    private tellLookers({ winner, why }: Ending): void {
        const { widgetId, outcome, why: reason } = this.set.end;
        const said = winner === null ? "It's a draw!" : `${this.chairs[winner].player.displayName} has won!`;
        const looking = [...this.lookers.keys()];
        for (const player of looking) {
            player.outgoingPackets.updateWidgetString(widgetId, outcome, said);
            player.outgoingPackets.updateWidgetString(widgetId, reason, why);
        }
        void schedule(LOOK_ON_TICKS).then(() => {
            for (const player of looking) {
                const stop = this.lookers.get(player);
                stop?.();
                if (stop && player.interfaceState.widgetOpen('screen', widgetId)) {
                    player.interfaceState.closeAllSlots();
                }
            }
        });
    }
}

/** Has a player stand somewhere in the middle of a game's own room, clear of its ladder and its walls. */
const goesToTheRoomOf = (player: Player, { room: { x, y, w, h } }: BoardGame): void => {
    const middle = new Position(x + w / 2, y + h / 2, 0);
    player.teleport(freeTileIn(player, { x: x + 1, y: y + 1, w: w - 2, h: h - 2, level: 0 }) ?? middle);
};

/** One whom a server that fell over had saved on a stool, which nobody can sit on by themselves: they stand in a game's room again. */
export const getUpFromTheTable = (player: Player): void => {
    if (isSeat(player.position)) {
        void schedule(1).then(() => {
            if (!player.hasLeft && !matchOf(player) && isSeat(player.position)) {
                goesToTheRoomOf(player, GAMES.runelink);
            }
        });
    }
};
