import type { Player } from '@engine/world/actor/player/player';
import { DRAUGHTS } from '@plugins/minigames/games-room/draughts';
import { type Piece, across, matchOf } from '@plugins/minigames/games-room/match';
import type { PlayerChannel } from './player';
import { Option, boardGamers } from './util/board-games';

/**
 * Draughts in the Burthorpe Games Room between two clients, each with their own men at the foot of the board: steps, what must be taken, a king, and the ways
 * it ends (Jagex's manual, article 1978, 2 November 2006; Lost City 377). What may be moved where is draughts.test.ts's.
 */
describe('Draughts', () => {
    const { play, end } = DRAUGHTS;
    const Item = { FIRE: 3881, WATER: 3882, FIRE_KING: 3869, WATER_KING: 3870 };
    const d = boardGamers(DRAUGHTS);
    const playerOf = (channel: PlayerChannel): Player => (channel === d.first ? d.one() : d.two());

    /** By hand from the packet on: the harness has no mouse that is held down and drawn along, which is how a piece is moved. */
    const drag = async (channel: PlayerChannel, from: number, to: number): Promise<void> => {
        const player = playerOf(channel);
        await player.actionPipeline.call('item_swap', player, from, to, { widgetId: play.widgetId, containerId: play.board });
        await d.time.advance(2);
    };
    const line = (channel: PlayerChannel, child = play.move) => d.textOf(channel, play.widgetId, child);
    /** The pieces in one's window by their places in it. */
    const seen = async (channel: PlayerChannel, widgetId = play.widgetId, child = play.board): Promise<Record<number, number>> => {
        const items = (await d.open(channel)).find(({ id }) => id === ((widgetId << 16) | child))?.items ?? [];
        return Object.fromEntries(items.map(({ slot, id }) => [slot, id]));
    };
    /** By hand: a game far on, its pieces by their places as the one whose turn it is sees them. */
    const setBoard = async (mine: Record<number, boolean>, theirs: Record<number, boolean>) => {
        const turns = await d.turns();
        const match = matchOf(playerOf(turns.mover))!;
        const { board, turn: seat } = match;
        board.fill(null);
        for (const [places, owner] of [
            [mine, seat],
            [theirs, across(seat)],
        ] as const) {
            for (const [place, crowned] of Object.entries(places)) {
                board[match.squareAt(seat, Number(place))] = { seat: owner, crowned } satisfies Piece;
            }
        }
        match.boardChanged();
        await d.time.advance(1);
        return turns;
    };

    beforeAll(async () => {
        await d.beginInTheHall(1978);
    }, 240_000);

    afterAll(async () => {
        await d.scene.destroy();
    });

    it('has each see their own men at the foot of the board', async () => {
        await d.sitDown([Option.TWO_MINUTES]);
        for (const [channel, mine, theirs] of [
            [d.first, Item.FIRE, Item.WATER],
            [d.second, Item.WATER, Item.FIRE],
        ] as const) {
            const board = await seen(channel);
            expect(Object.values(board)).toHaveLength(24);
            expect([board[1], board[23], board[40], board[62]]).toEqual([theirs, theirs, mine, mine]);
        }
    }, 200_000);

    it('has them drag a piece in turn, and puts one back that may not go there', async () => {
        const { mover, other } = await d.turns();
        const [mine, theirs] = [(await seen(mover))[40], (await seen(mover))[1]];
        await drag(other, 40, 33);
        expect(await line(other)).toBe('It is not your turn!');
        await drag(mover, 40, 32);
        expect(await line(mover)).toBe('Illegal move!');
        expect((await seen(mover))[40]).toBe(mine);
        await drag(mover, 40, 33);
        expect(await seen(mover)).toMatchObject({ 33: mine });
        expect(await seen(other)).toMatchObject({ 30: mine, 40: theirs });
        expect((await d.turns()).mover).toBe(other);
    }, 120_000);

    it('has a piece taken that can be, and the next with the same one, until none is left', async () => {
        const { mover, other } = await setBoard({ 42: false, 47: false }, { 35: false, 21: false });
        await drag(mover, 47, 38);
        expect(await line(mover)).toBe('There is a piece you must take!');
        await drag(mover, 42, 28);
        expect(await line(mover)).toBe('You can take another piece!');
        await drag(mover, 47, 38);
        expect(await line(mover)).toBe('You must use the same piece!');
        const before = d.ranks();
        await drag(mover, 28, 14);
        // Two turns are not yet a game that moves a rank
        expect(await d.endOf(mover)).toEqual(['You win!', 'Player took all pieces!', null]);
        expect(await d.endOf(other)).toEqual(['You lose!', 'Player took all pieces!', null]);
        expect(d.ranks()).toEqual(before);
        expect(Object.keys(await seen(mover, end.widgetId, end.board))).toEqual(['14', '47']);
        expect([d.one(), d.two()].map(d.isInTheRoom)).toEqual([true, true]);
    }, 120_000);

    it('crowns a man at the far end, and is won when the other cannot move', async () => {
        await d.together();
        await d.sitDown([Option.TWO_MINUTES]);
        const { mover, other } = await setBoard({ 10: false, 28: false }, { 40: false, 56: true });
        const [king, theirKing] = mover === d.first ? [Item.FIRE_KING, Item.WATER_KING] : [Item.WATER_KING, Item.FIRE_KING];
        await drag(mover, 10, 1);
        expect(await seen(mover)).toMatchObject({ 1: king, 56: theirKing });
        // The other's king is at 7 in their own window, and goes back and forth
        await drag(other, 7, 14);
        await drag(mover, 1, 10);
        await drag(other, 14, 7);
        expect((await d.turns()).mover).toBe(mover);
        const board = await setBoard({ 10: true, 14: false, 28: false }, { 7: false });
        await drag(board.mover, 28, 21);
        expect(await d.endOf(mover)).toEqual(['You win!', 'Player could not move.', 'Rank change: +50']);
        expect(await d.endOf(other)).toEqual(['You lose!', 'Player could not move.', 'Rank change: -50']);
        expect([...d.ranks()].sort()).toEqual([1050, 950]);
    }, 200_000);

    it('is a draw after forty moves with nothing taken', async () => {
        await d.together();
        await d.sitDown([Option.TWO_MINUTES]);
        const { mover, other } = await setBoard({ 56: true }, { 7: true });
        for (let move = 0; move < 40; move++) {
            expect(await d.screenOf(mover)).toBe(play.widgetId);
            const there = Math.floor(move / 2) % 2 === 0;
            await drag(move % 2 === 0 ? mover : other, there ? 56 : 49, there ? 49 : 56);
        }
        for (const channel of [mover, other]) {
            expect(await d.endOf(channel)).toEqual(["It's a draw!", 'Nothing happened for 40 moves.', null]);
        }
    }, 400_000);

    it('takes for one whose time is up, as often as it can', async () => {
        await d.together();
        await d.sitDown([Option.FIFTEEN_SECONDS]);
        const { mover } = await setBoard({ 42: false, 47: false }, { 35: false, 21: false, 5: false });
        await d.time.advance(26);
        const board = await seen(mover);
        expect(Object.keys(board).sort()).toEqual(['14', '47', '5']);
    }, 200_000);
});
